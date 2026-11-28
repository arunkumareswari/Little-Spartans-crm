import type { Clock } from '../../core/context.js';
import { InvalidCodeError, ValidationError } from '../../core/errors.js';
import type { Notifier } from '../../integrations/notifier.js';
import { maskPhone, normaliseIndianMobile } from '../../lib/phone.js';
import { randomNumericCode, type TokenHasher } from '../../lib/token-hasher.js';
import type { AuditRepository } from '../audit/audit.repository.js';
import type { AuthTokenRepository, UserRecord, UserRepository } from './identity.repository.js';
import type { LoginGuard, RequestMeta } from './login-guard.js';
import type { IssuedSession, SessionIssuer } from './session-issuer.js';

const OTP_MINUTES = 5;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_ATTEMPTS = 5;

/**
 * Parent sign-in with a 6-digit code sent to their registered mobile (UC-70).
 * Responses never reveal whether a number is registered.
 */
export class OtpLoginService {
  constructor(
    private readonly deps: {
      users: UserRepository;
      tokens: AuthTokenRepository;
      audit: AuditRepository;
      tokenHasher: TokenHasher;
      notifier: Notifier;
      guard: LoginGuard;
      issuer: SessionIssuer;
      clock: Clock;
    },
  ) {}

  async request(rawPhone: string, meta: RequestMeta): Promise<void> {
    const phone = this.normalise(rawPhone);
    const user = await this.findParent(phone);
    if (!user) {
      await this.deps.audit.append({
        actorUserId: null, actorRole: null, action: 'auth.otp_unknown_number', entityType: 'user',
        after: { phone: maskPhone(phone) }, ip: meta.ip ?? null, requestId: meta.requestId ?? null,
      });
      return;
    }
    const { tokens, tokenHasher, clock, notifier } = this.deps;
    const now = clock.now();
    const last = await tokens.latestCreatedAt(user.id, 'LOGIN_OTP');
    if (last && now.getTime() - last.getTime() < RESEND_COOLDOWN_SECONDS * 1000) return; // silently throttle

    const code = randomNumericCode();
    await tokens.consumeAll(user.id, 'LOGIN_OTP', now);
    await tokens.create({
      userId: user.id, purpose: 'LOGIN_OTP', tokenHash: tokenHasher.hash('LOGIN_OTP', `${user.id}:${code}`),
      expiresAt: new Date(now.getTime() + OTP_MINUTES * 60_000),
    });
    await notifier.send({
      channel: 'WHATSAPP', to: phone, template: 'OTP_LOGIN',
      params: { code, minutes: String(OTP_MINUTES) }, secretParams: ['code'],
    });
  }

  async verify(rawPhone: string, code: string, meta: RequestMeta): Promise<{ session: IssuedSession; userId: string }> {
    const phone = this.normalise(rawPhone);
    const user = await this.findParent(phone);
    if (!user) throw new InvalidCodeError();
    this.deps.guard.assertNotLocked(user);

    const { tokens, tokenHasher, clock, users } = this.deps;
    const now = clock.now();
    const token = await tokens.latestActive(user.id, 'LOGIN_OTP', now);
    if (!token) throw new InvalidCodeError();

    if (token.tokenHash !== tokenHasher.hash('LOGIN_OTP', `${user.id}:${code.trim()}`)) {
      const attempts = await tokens.incrementAttempts(token.id);
      if (attempts >= MAX_ATTEMPTS) await tokens.consume(token.id, now);
      await this.deps.guard.registerFailure(user, 'otp', meta);
      throw new InvalidCodeError();
    }

    await tokens.consume(token.id, now);
    if (user.status === 'INVITED') {
      // Proving control of the registered number activates an invited parent.
      await users.setStatus(user.id, 'ACTIVE');
      user.status = 'ACTIVE';
    }
    return { session: await this.deps.issuer.issue(user, 'otp', meta), userId: user.id };
  }

  private normalise(rawPhone: string): string {
    const phone = normaliseIndianMobile(rawPhone);
    if (!phone) throw new ValidationError('Enter a valid 10-digit Indian mobile number', [{ path: 'phone', message: 'Enter a valid 10-digit mobile number' }]);
    return phone;
  }

  private async findParent(phone: string): Promise<UserRecord | null> {
    const user = await this.deps.users.findByPhone(phone);
    if (!user || !user.roles.includes('PARENT') || user.status === 'SUSPENDED') return null;
    return user;
  }
}
