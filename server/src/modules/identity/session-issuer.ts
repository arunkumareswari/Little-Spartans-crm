import type { Clock } from '../../core/context.js';
import { ForbiddenError } from '../../core/errors.js';
import { ROLE_PRIORITY, type RoleName } from '../../core/permissions.js';
import { generateToken, hashToken } from '../../lib/tokens.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { SessionRepository, UserRecord, UserRepository } from './identity.repository.js';
import type { RequestMeta } from './login-guard.js';

export type LoginMethod = 'password' | 'password+totp' | 'otp';

export interface IssuedSession {
  token: string;
  expiresAt: Date;
  activeRole: RoleName;
}

export function pickDefaultRole(roles: readonly RoleName[]): RoleName | null {
  return ROLE_PRIORITY.find((role) => roles.includes(role)) ?? null;
}

/** Creates sessions once a user has fully proved who they are. Parents stay signed in longer than staff. */
export class SessionIssuer {
  constructor(
    private readonly deps: { sessions: SessionRepository; users: UserRepository; audit: AuditRepository; clock: Clock },
    private readonly ttlHours: { staff: number; parent: number },
  ) {}

  async issue(user: UserRecord, method: LoginMethod, meta: RequestMeta): Promise<IssuedSession> {
    if (user.status !== 'ACTIVE') throw new ForbiddenError('This account is not active. Please contact the academy.');
    const activeRole = pickDefaultRole(user.roles);
    if (!activeRole) throw new ForbiddenError('This account has no role assigned.');

    const now = this.deps.clock.now();
    const hours = activeRole === 'PARENT' ? this.ttlHours.parent : this.ttlHours.staff;
    const expiresAt = new Date(now.getTime() + hours * 3_600_000);
    const token = generateToken();
    const session = await this.deps.sessions.create({
      userId: user.id, tokenHash: hashToken(token), activeRole, expiresAt, ip: meta.ip, userAgent: meta.userAgent,
    });
    await this.deps.users.recordSuccessfulLogin(user.id, now);
    await this.deps.audit.append(
      auditFrom(
        { userId: user.id, role: activeRole, ip: meta.ip, requestId: meta.requestId },
        { action: 'auth.login', entityType: 'auth_session', entityId: session.id, after: { method } },
      ),
    );
    return { token, expiresAt, activeRole };
  }
}
