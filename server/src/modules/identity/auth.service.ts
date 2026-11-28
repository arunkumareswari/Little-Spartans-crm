import type { AuthContext, Clock } from '../../core/context.js';
import {
  AccountLockedError,
  ForbiddenError,
  InvalidCredentialsError,
  UnauthenticatedError,
} from '../../core/errors.js';
import { ROLE_PRIORITY, type Permission, type RoleName } from '../../core/permissions.js';
import type { PasswordHasher } from '../../lib/password-hasher.js';
import { generateToken, hashToken } from '../../lib/tokens.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type {
  PermissionRepository,
  SessionRepository,
  UserRecord,
  UserRepository,
} from './identity.repository.js';

export interface AuthServiceDeps {
  users: UserRepository;
  sessions: SessionRepository;
  permissions: PermissionRepository;
  audit: AuditRepository;
  hasher: PasswordHasher;
  clock: Clock;
  options: {
    sessionTtlHours: number;
    maxFailedAttempts?: number;
    lockoutMinutes?: number;
  };
}

export interface RequestMeta {
  ip?: string | undefined;
  userAgent?: string | undefined;
  requestId?: string | undefined;
}

export interface CurrentUser {
  id: string;
  email: string | null;
  fullName: string;
  roles: RoleName[];
  activeRole: RoleName;
  permissions: Permission[];
  mustResetPassword: boolean;
}

export interface LoginResult {
  token: string;
  expiresAt: Date;
  user: CurrentUser;
}

export function pickDefaultRole(roles: readonly RoleName[]): RoleName | null {
  return ROLE_PRIORITY.find((role) => roles.includes(role)) ?? null;
}

export class AuthService {
  private readonly maxFailedAttempts: number;
  private readonly lockoutMs: number;
  private dummyHash: Promise<string> | null = null;

  constructor(private readonly deps: AuthServiceDeps) {
    this.maxFailedAttempts = deps.options.maxFailedAttempts ?? 5;
    this.lockoutMs = (deps.options.lockoutMinutes ?? 15) * 60_000;
  }

  async login(email: string, password: string, meta: RequestMeta): Promise<LoginResult> {
    const { users, sessions, audit, hasher, clock } = this.deps;
    const now = clock.now();
    const user = await users.findByEmail(email.trim().toLowerCase());

    if (!user || !user.passwordHash) {
      // Spend the same time as a real check so attackers can't probe which emails exist.
      await hasher.verify(await this.getDummyHash(), password);
      await audit.append({
        actorUserId: null, actorRole: null, action: 'auth.login_failed', entityType: 'user',
        after: { reason: 'unknown_account' }, ip: meta.ip ?? null, requestId: meta.requestId ?? null,
      });
      throw new InvalidCredentialsError();
    }

    if (user.lockedUntil && user.lockedUntil > now) {
      throw new AccountLockedError(user.lockedUntil);
    }

    const valid = await hasher.verify(user.passwordHash, password);
    if (!valid) {
      await this.registerFailure(user, now, meta);
      throw new InvalidCredentialsError();
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenError('This account is not active. Please contact the academy.');
    }

    const activeRole = pickDefaultRole(user.roles);
    if (!activeRole) throw new ForbiddenError('This account has no role assigned.');

    const token = generateToken();
    const expiresAt = new Date(now.getTime() + this.deps.options.sessionTtlHours * 3_600_000);
    const session = await sessions.create({
      userId: user.id, tokenHash: hashToken(token), activeRole, expiresAt, ip: meta.ip, userAgent: meta.userAgent,
    });
    await users.recordSuccessfulLogin(user.id, now);
    await audit.append(
      auditFrom(
        { userId: user.id, role: activeRole, ip: meta.ip, requestId: meta.requestId },
        { action: 'auth.login', entityType: 'auth_session', entityId: session.id },
      ),
    );

    return { token, expiresAt, user: await this.toCurrentUser(user, activeRole) };
  }

  /** Resolves a raw session token into an authenticated context, or throws. */
  async authenticate(token: string, meta: RequestMeta = {}): Promise<AuthContext> {
    const session = await this.deps.sessions.findByTokenHash(hashToken(token), this.deps.clock.now());
    if (!session || session.user.status !== 'ACTIVE') throw new UnauthenticatedError();
    const permissions = await this.deps.permissions.permissionsFor(session.activeRole);
    return {
      userId: session.userId,
      sessionId: session.id,
      role: session.activeRole,
      permissions: new Set(permissions),
      ip: meta.ip,
      requestId: meta.requestId,
    };
  }

  async logout(auth: AuthContext): Promise<void> {
    await this.deps.sessions.revoke(auth.sessionId, this.deps.clock.now());
    await this.deps.audit.append(
      auditFrom(auth, { action: 'auth.logout', entityType: 'auth_session', entityId: auth.sessionId }),
    );
  }

  async currentUser(auth: AuthContext): Promise<CurrentUser> {
    const user = await this.deps.users.findById(auth.userId);
    if (!user) throw new UnauthenticatedError();
    return this.toCurrentUser(user, auth.role);
  }

  private async registerFailure(user: UserRecord, now: Date, meta: RequestMeta): Promise<void> {
    const failed = user.failedLoginCount + 1;
    const lockedUntil = failed >= this.maxFailedAttempts ? new Date(now.getTime() + this.lockoutMs) : null;
    await this.deps.users.recordFailedLogin(user.id, lockedUntil ? 0 : failed, lockedUntil);
    await this.deps.audit.append({
      actorUserId: user.id, actorRole: null, action: lockedUntil ? 'auth.locked' : 'auth.login_failed',
      entityType: 'user', entityId: user.id, after: { failedAttempts: failed },
      ip: meta.ip ?? null, requestId: meta.requestId ?? null,
    });
  }

  private async toCurrentUser(user: UserRecord, activeRole: RoleName): Promise<CurrentUser> {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      roles: user.roles,
      activeRole,
      permissions: await this.deps.permissions.permissionsFor(activeRole),
      mustResetPassword: user.mustResetPassword,
    };
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.deps.hasher.hash('timing-equaliser-not-a-real-password');
    return this.dummyHash;
  }
}
