import type { FastifyBaseLogger } from 'fastify';
import { maskPhone } from '../lib/phone.js';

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

/** R2-05: "priya.k@gmail.com" → "pr***@gmail.com"; a 1-2 character name keeps only its first character. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0) return '[redacted]';
  const local = email.slice(0, at);
  return `${local.slice(0, Math.min(2, local.length - 1))}***${email.slice(at)}`;
}

/** R2-05: the recipient as it may appear in a production log: never the full address or number. */
export function maskRecipient(channel: NotificationChannel, to: string): string {
  if (channel === 'EMAIL') return maskEmail(to);
  return /^\+\d{8,15}$/.test(to) ? maskPhone(to) : '[redacted]';
}

/**
 * Development adapter: writes messages to the server log so developers can
 * use invite links and OTPs locally. Secrets are redacted and the recipient is masked unless `revealSecrets`.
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
    const to = this.revealSecrets ? message.to : maskRecipient(message.channel, message.to);
    this.logger.info({ notification: { ...message, to, params } }, `[notifier:log] ${message.template} → ${message.channel}`);
  }
}

/**
 * The notifier the server uses until real adapters exist. Codes, links and tokens (`secretParams`) are
 * printed only outside production; in production they are written as [redacted] and the recipient's email or phone
 * number is masked (R2-05).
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
