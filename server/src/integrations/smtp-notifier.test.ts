import { describe, expect, it, vi } from 'vitest';
import { MemoryNotifier, type OutboundMessage } from './notifier.js';
import { SmtpNotifier, type SendMail } from './smtp-notifier.js';

const logger = { info: vi.fn(), warn: vi.fn() };
const reset: OutboundMessage = { channel: 'EMAIL', to: 'priya@example.com', template: 'PASSWORD_RESET', params: { name: 'Priya', link: 'https://x/reset#token=abc', minutes: '30' }, secretParams: ['link'] };

describe('SmtpNotifier', () => {
  it('emails the reset link from our address', async () => {
    const send = vi.fn<SendMail>().mockResolvedValue({});
    await new SmtpNotifier('no-reply@ls.test', send, new MemoryNotifier(), logger).send(reset);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ from: 'no-reply@ls.test', to: 'priya@example.com', text: expect.stringContaining('https://x/reset#token=abc') }));
  });

  it('leaves WhatsApp codes to the other adapter', async () => {
    const send = vi.fn<SendMail>();
    const fallback = new MemoryNotifier();
    await new SmtpNotifier('a@ls.test', send, fallback, logger).send({ channel: 'WHATSAPP', to: '+919840000001', template: 'OTP_LOGIN', params: { code: '1' } });
    expect(send).not.toHaveBeenCalled();
    expect(fallback.sent).toHaveLength(1);
  });

  it('a failed send does not fail the request, and the link and address stay out of the log', async () => {
    logger.warn.mockClear();
    const send = vi.fn<SendMail>().mockRejectedValue(Object.assign(new Error('rejected priya@example.com'), { code: 'EAUTH' }));
    await expect(new SmtpNotifier('a@ls.test', send, new MemoryNotifier(), logger).send(reset)).resolves.toBeUndefined();
    expect(JSON.stringify(logger.warn.mock.calls)).not.toMatch(/priya@|token=/);
  });
});
