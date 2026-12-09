import type { Clock } from '../../core/context.js';
import { AccountLockedError } from '../../core/errors.js';
import type { AuditRepository } from '../audit/audit.repository.js';
import type { UserRecord, UserRepository } from './identity.repository.js';

export interface RequestMeta {
  ip?: string | undefined;
  userAgent?: string | undefined;
  requestId?: string | undefined;
}

/**
 * Account lockout shared by every sign-in factor (password, OTP, TOTP):
 * N consecutive failures lock the account for a fixed period. The count is reset by a
 * successful sign-in or a password change, and starts again at 1 once a lock has expired.
 */
export class LoginGuard {
  private readonly maxFailedAttempts: number;
  private readonly lockoutMs: number;

  constructor(
    private readonly deps: { users: UserRepository; audit: AuditRepository; clock: Clock },
    options: { maxFailedAttempts?: number; lockoutMinutes?: number } = {},
  ) {
    this.maxFailedAttempts = options.maxFailedAttempts ?? 5;
    this.lockoutMs = (options.lockoutMinutes ?? 15) * 60_000;
  }

  assertNotLocked(user: UserRecord): void {
    if (user.lockedUntil && user.lockedUntil > this.deps.clock.now()) throw new AccountLockedError(user.lockedUntil);
  }

  /** F-05: the count comes back from one atomic UPDATE, so parallel failures are never lost. */
  async registerFailure(user: UserRecord, factor: 'password' | 'otp' | 'totp', meta: RequestMeta): Promise<void> {
    const now = this.deps.clock.now();
    const state = await this.deps.users.registerFailedLogin(user.id, {
      now, maxAttempts: this.maxFailedAttempts, lockUntil: new Date(now.getTime() + this.lockoutMs),
    });
    const failed = state.failedLoginCount;
    user.failedLoginCount = failed;
    user.lockedUntil = state.lockedUntil;
    const justLocked = failed === this.maxFailedAttempts;
    await this.deps.audit.append({
      actorUserId: user.id, actorRole: null, action: justLocked ? 'auth.locked' : 'auth.login_failed',
      entityType: 'user', entityId: user.id, after: { factor, failedAttempts: failed },
      ip: meta.ip ?? null, requestId: meta.requestId ?? null,
    });
  }
}
