import { buildApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createContainer } from './container.js';
import { LogNotifier } from './integrations/notifier.js';
import { createLogger } from './lib/logger.js';
import { createPrismaClient } from './lib/prisma.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config);
  const prisma = createPrismaClient(config.databaseUrl);
  // Until the WhatsApp/email adapters land (Module 7), messages go to the log.
  // Codes and links are only printed outside production.
  const notifier = new LogNotifier(logger, config.nodeEnv !== 'production');
  if (config.nodeEnv === 'production') logger.warn('Notifier is the log adapter: OTPs and invite emails are not delivered yet');

  const app = await buildApp(config, createContainer(config, prisma, notifier), logger);

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'Shutting down');
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ host: config.host, port: config.port });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
