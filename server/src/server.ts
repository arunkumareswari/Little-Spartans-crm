import { buildApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createContainer } from './container.js';
import { createLogNotifier } from './integrations/notifier.js';
import { SmtpNotifier, smtpSender } from './integrations/smtp-notifier.js';
import { createLogger } from './lib/logger.js';
import { createPrismaClient } from './lib/prisma.js';
import { createShutdown, installProcessHandlers } from './lib/process-lifecycle.js';
import { CoachCalendarService } from './modules/calendar/coach-calendar.service.js';
import { WhatsappSenderLoop } from './modules/whatsapp/whatsapp-sender.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config);
  const prisma = createPrismaClient(config.databaseUrl);
  // Without mail settings, and for WhatsApp codes, messages go to the log; secrets only outside production.
  const log = createLogNotifier(config.nodeEnv, logger);
  const notifier = config.smtp ? new SmtpNotifier(config.smtp.from, smtpSender(config.smtp), log, logger) : log;

  const container = createContainer(config, prisma, notifier);
  const app = await buildApp(config, container, logger);
  const whatsappSender = new WhatsappSenderLoop(
    async () => {
      // Each step on its own: one failing (logged) does not hold up the others.
      let n = 0;
      for (const step of [
        () => container.whatsappCampaignService.startDue(),
        () => container.whatsappAutomationService.runEvents(),
        () => container.whatsappAutomationService.runDaily(),
        () => container.whatsappService.processQueue(),
      ]) {
        try {
          n += await step();
        } catch (err) {
          app.log.error({ err }, 'whatsapp sender step failed');
        }
      }
      return n;
    },
    config.whatsappSenderIntervalSeconds * 1000,
    app.log,
  );

  // Coach calendar invites need a mailbox; without one nothing is sent.
  const calendar = config.smtp
    ? new CoachCalendarService({ prisma, clock: { now: () => new Date() }, from: config.smtp.from, sendMail: smtpSender(config.smtp), logger })
    : null;
  const calendarLoop = calendar ? new WhatsappSenderLoop(() => calendar.sync(), 120_000, app.log) : null;

  const shutdown = createShutdown({
    close: async () => { await whatsappSender.stop(); await calendarLoop?.stop(); await app.close(); await prisma.$disconnect(); },
    logger: app.log,
    exit: (code) => process.exit(code),
  });
  installProcessHandlers(process, app.log, shutdown);

  await app.listen({ host: config.host, port: config.port });
  whatsappSender.start();
  calendarLoop?.start();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
