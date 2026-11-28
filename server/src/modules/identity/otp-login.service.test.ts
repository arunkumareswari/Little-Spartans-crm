import { beforeEach, describe, expect, it } from 'vitest';
import { identityWorld, makeUser } from '../../../test/fakes.js';
import { AccountLockedError, InvalidCodeError, ValidationError } from '../../core/errors.js';
import { OtpLoginService } from './otp-login.service.js';

describe('OtpLoginService (parent mobile sign-in)', () => {
  let world: ReturnType<typeof identityWorld>;
  let service: OtpLoginService;
  const parent = () => world.users.users.find((u) => u.roles.includes('PARENT'))!;
  const sentCode = () => world.notifier.last('OTP_LOGIN')!.params.code!;

  beforeEach(() => {
    world = identityWorld([
      makeUser({ email: null, phoneE164: '+919876543210', roles: ['PARENT'], status: 'INVITED', passwordHash: null, fullName: 'Priya' }),
      makeUser({ email: 'coach@example.com', phoneE164: '+919000000001', roles: ['COACH'] }),
    ]);
    service = new OtpLoginService(world);
  });

  it('sends a 6-digit code on WhatsApp to a registered parent, whatever format they type', async () => {
    await service.request('98765 43210', {});
    const message = world.notifier.last('OTP_LOGIN')!;
    expect(message).toMatchObject({ channel: 'WHATSAPP', to: '+919876543210', secretParams: ['code'] });
    expect(message.params.code).toMatch(/^\d{6}$/);
    expect(world.tokens.tokens[0]!.tokenHash).not.toContain(message.params.code); // stored as HMAC only
  });

  it('stays silent for unknown numbers and for staff numbers (no account enumeration)', async () => {
    await service.request('9123456789', {});
    await service.request('9000000001', {});
    expect(world.notifier.sent).toHaveLength(0);
    expect(world.audit.actions()).toEqual(['auth.otp_unknown_number', 'auth.otp_unknown_number']);
  });

  it('rejects malformed numbers with a field error', async () => {
    await expect(service.request('12345', {})).rejects.toBeInstanceOf(ValidationError);
  });

  it('signs in with the right code, activates an invited parent and gives a 30-day session', async () => {
    await service.request('9876543210', {});
    const { session } = await service.verify('+91 98765 43210', sentCode(), {});
    expect(session.activeRole).toBe('PARENT');
    expect(session.expiresAt.getTime() - world.clock.now().getTime()).toBe(720 * 3_600_000);
    expect(parent().status).toBe('ACTIVE');
    // Single use.
    await expect(service.verify('9876543210', sentCode(), {})).rejects.toBeInstanceOf(InvalidCodeError);
  });

  it('throttles resends to one per minute and invalidates older codes', async () => {
    await service.request('9876543210', {});
    await service.request('9876543210', {});
    expect(world.notifier.sent).toHaveLength(1);
    const first = sentCode();
    world.clock.advanceMinutes(1.1);
    await service.request('9876543210', {});
    expect(world.notifier.sent).toHaveLength(2);
    if (first !== sentCode()) await expect(service.verify('9876543210', first, {})).rejects.toBeInstanceOf(InvalidCodeError);
    await expect(service.verify('9876543210', sentCode(), {})).resolves.toBeDefined();
  });

  it('expires codes after 5 minutes', async () => {
    await service.request('9876543210', {});
    world.clock.advanceMinutes(5.1);
    await expect(service.verify('9876543210', sentCode(), {})).rejects.toBeInstanceOf(InvalidCodeError);
  });

  it('wrong codes lock the account', async () => {
    await service.request('9876543210', {});
    for (let i = 0; i < 3; i++) {
      await expect(service.verify('9876543210', '000000', {})).rejects.toBeInstanceOf(InvalidCodeError);
    }
    await expect(service.verify('9876543210', sentCode(), {})).rejects.toBeInstanceOf(AccountLockedError);
  });
});
