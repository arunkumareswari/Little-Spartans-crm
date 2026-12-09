import { buildApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createContainer } from './container.js';
import { createLogNotifier } from './integrations/notifier.js';
import { createLogger } from './lib/logger.js';
import { createPrismaClient } from './lib/prisma.js';
import { createShutdown, installProcessHandlers } from './lib/process-lifecycle.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config);
  const prisma = createPrismaClient(config.databaseUrl);
  // Until the WhatsApp/email adapters land (Module 7), messages go to the log; secrets only outside production.
  const notifier = createLogNotifier(config.nodeEnv, logger);

  const app = await buildApp(config, createContainer(config, prisma, notifier), logger);

  const shutdown = createShutdown({
    close: async () => { await app.close(); await prisma.$disconnect(); },
    logger: app.log,
    exit: (code) => process.exit(code),
  });
  installProcessHandlers(process, app.log, shutdown);

  await app.listen({ host: config.host, port: config.port });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
