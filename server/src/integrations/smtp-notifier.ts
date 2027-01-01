import nodemailer from 'nodemailer';
import type { FastifyBaseLogger } from 'fastify';
import { maskRecipient, type Notifier, type OutboundMessage } from './notifier.js';

export interface SmtpSettings {
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
}

export interface Mail {
  from: string;
  to: string;
  subject: string;
  text: string;
  icalEvent?: { method: 'REQUEST' | 'CANCEL'; content: string };
}

export type SendMail = (mail: Mail) => Promise<unknown>;

/** Port 465 is TLS from the start; other ports must upgrade with STARTTLS, so the password never travels in the clear. */
export function smtpSender(s: SmtpSettings): SendMail {
  const transport = nodemailer.createTransport({
    host: s.host, port: s.port, secure: s.port === 465, requireTLS: s.port !== 465,
    auth: { user: s.user, pass: s.password }, connectionTimeout: 10_000, socketTimeout: 15_000,
  });
  return (mail) => transport.sendMail(mail);
}

function write(m: OutboundMessage): { subject: string; text: string } | null {
  const p = m.params;
  if (m.template === 'PASSWORD_RESET') {
    return {
      subject: 'Reset your Little Spartans password',
      text: `Hi ${p.name},\n\nOpen this link to choose a new password. It works once, for ${p.minutes} minutes:\n${p.link}\n\nIf you did not ask for this, ignore this email.`,
    };
  }
  if (m.template === 'LOGIN_INVITE') {
    return {
      subject: 'Your Little Spartans account',
      text: `Hi ${p.name},\n\nAn account has been created for you. Open this link to set your password. It works once, for ${p.hours} hours:\n${p.link}`,
    };
  }
  return null;
}

/**
 * Sends the email messages over SMTP (Zoho or any other provider); everything else goes to `fallback`.
 * A failed send is logged and not thrown: "forgot password" must answer the same whether the address exists or not,
 * and an Admin still gets the invite link on screen.
 */
export class SmtpNotifier implements Notifier {
  constructor(
    private readonly from: string,
    private readonly sendMail: SendMail,
    private readonly fallback: Notifier,
    private readonly logger: Pick<FastifyBaseLogger, 'info' | 'warn'>,
  ) {}

  async send(message: OutboundMessage): Promise<void> {
    const mail = message.channel === 'EMAIL' ? write(message) : null;
    if (!mail) return this.fallback.send(message);
    const to = maskRecipient('EMAIL', message.to);
    try {
      await this.sendMail({ from: this.from, to: message.to, ...mail });
      this.logger.info({ to }, `${message.template} email sent`);
    } catch (error) {
      // The error code only: the full error can repeat the address or the link.
      this.logger.warn({ to, code: (error as { code?: string }).code }, `${message.template} email could not be sent`);
    }
  }
}
