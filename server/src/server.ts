import { buildApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createContainer } from './container.js';
import { createLogNotifier } from './integrations/notifier.js';
import { createLogger } from './lib/logger.js';
import { createPrismaClient } from './lib/prisma.js';
import { createShutdown, installProcessHandlers } from './lib/process-lifecycle.js';
import { WhatsappSenderLoop } from './modules/whatsapp/whatsapp-sender.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config);
  const prisma = createPrismaClient(config.databaseUrl);
  // Until the WhatsApp/email adapters land (Module 7), messages go to the log; secrets only outside production.
  const notifier = createLogNotifier(config.nodeEnv, logger);

  const container = createContainer(config, prisma, notifier);
  const app = await buildApp(config, container, logger);
  const whatsappSender = new WhatsappSenderLoop(
    async () => (await container.whatsappCampaignService.startDue()) + (await container.whatsappService.processQueue()),
    config.whatsappSenderIntervalSeconds * 1000,
    app.log,
  );

  const shutdown = createShutdown({
    close: async () => { await whatsappSender.stop(); await app.close(); await prisma.$disconnect(); },
    logger: app.log,
    exit: (code) => process.exit(code),
  });
  installProcessHandlers(process, app.log, shutdown);

  await app.listen({ host: config.host, port: config.port });
  whatsappSender.start();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
