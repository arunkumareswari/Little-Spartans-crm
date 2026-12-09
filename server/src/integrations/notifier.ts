import type { FastifyBaseLogger } from 'fastify';

/**
 * Outbound message port. Module 7 adds the WhatsApp (AiSensy/Interakt) and
 * email adapters; until then the log adapter is used. Services only depend
 * on this interface, so swapping providers needs no service changes.
 */
export type NotificationTemplate = 'LOGIN_INVITE' | 'PASSWORD_RESET' | 'OTP_LOGIN';
export type NotificationChannel = 'EMAIL' | 'WHATSAPP';

export interface OutboundMessage {
  channel: NotificationChannel;
  to: string;
  template: NotificationTemplate;
  params: Record<string, string>;
  /** Param keys whose values are secrets (codes, links) and must never be logged in production. */
  secretParams?: string[];
}

export interface Notifier {
  send(message: OutboundMessage): Promise<void>;
}

/**
 * Development adapter: writes messages to the server log so developers can
 * use invite links and OTPs locally. Secrets are redacted unless `revealSecrets`.
 */
export class LogNotifier implements Notifier {
  constructor(
    private readonly logger: Pick<FastifyBaseLogger, 'info' | 'warn'>,
    private readonly revealSecrets: boolean,
  ) {}

  async send(message: OutboundMessage): Promise<void> {
    const params = Object.fromEntries(
      Object.entries(message.params).map(([key, value]) => [
        key,
        !this.revealSecrets && message.secretParams?.includes(key) ? '[redacted]' : value,
      ]),
    );
    this.logger.info({ notification: { ...message, params } }, `[notifier:log] ${message.template} → ${message.channel}`);
  }
}

/**
 * The notifier the server uses until real adapters exist. Codes, links and tokens (`secretParams`) are
 * printed only outside production; in production they are written as [redacted].
 */
export function createLogNotifier(nodeEnv: 'development' | 'test' | 'production', logger: Pick<FastifyBaseLogger, 'info' | 'warn'>): LogNotifier {
  if (nodeEnv === 'production') logger.warn('Notifier is the log adapter: OTPs and invite emails are not delivered yet');
  return new LogNotifier(logger, nodeEnv !== 'production');
}

/** Test adapter: keeps messages in memory for assertions. */
export class MemoryNotifier implements Notifier {
  readonly sent: OutboundMessage[] = [];
  async send(message: OutboundMessage): Promise<void> {
    this.sent.push(message);
  }
  last(template?: NotificationTemplate): OutboundMessage | undefined {
    return [...this.sent].reverse().find((m) => !template || m.template === template);
  }
}
