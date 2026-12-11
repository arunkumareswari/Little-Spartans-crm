import type { AuthTokenPurpose, Prisma, Role, UserStatus } from '@prisma/client';
import type { Page, PaginationQuery } from '../../core/pagination.js';
import type { Permission, RoleName } from '../../core/permissions.js';
import type { DbClient } from '../../lib/prisma.js';

// ─── Domain shapes (no Prisma types leak to services) ───────────────

export interface UserRecord {
  id: string;
  email: string | null;
  phoneE164: string | null;
  fullName: string;
  passwordHash: string | null;
  status: UserStatus;
  roles: RoleName[];
  failedLoginCount: number;
  lockedUntil: Date | null;
  mustResetPassword: boolean;
  mfaEnabled: boolean;
  totpSecretEnc: Uint8Array | null;
  mfaLastStep: number | null;
  lastLoginAt: Date | null;
  createdAt: Date;
}

export interface SessionRecord {
  id: string;
  userId: string;
  activeRole: RoleName;
  expiresAt: Date;
  user: { id: string; status: UserStatus; mfaEnabled: boolean };
}

export interface NewSession {
  userId: string;
  tokenHash: string;
  activeRole: RoleName;
  expiresAt: Date;
  ip?: string | undefined;
  userAgent?: string | undefined;
}

export interface NewUser {
  email: string | null;
  phoneE164: string | null;
  fullName: string;
  roles: RoleName[];
  status: UserStatus;
  grantedBy: string | null;
}

export interface UserFilter extends PaginationQuery {
  role?: RoleName | undefined;
  status?: UserStatus | undefined;
  search?: string | undefined;
}

export interface MfaState {
  totpSecretEnc: Uint8Array | null;
  mfaEnabled: boolean;
  mfaLastStep: number | null;
}

export interface AuthTokenRecord {
  id: string;
  userId: string;
  purpose: AuthTokenPurpose;
  tokenHash: string;
  expiresAt: Date;
  attempts: number;
  createdAt: Date;
}

// ─── Contracts ──────────────────────────────────────────────────────

export interface FailedLoginRule {
  now: Date;
  maxAttempts: number;
  lockUntil: Date;
}

export interface FailedLoginState {
  failedLoginCount: number;
  lockedUntil: Date | null;
}

export interface UserRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findByPhone(phoneE164: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  list(filter: UserFilter): Promise<Page<UserRecord>>;
  create(user: NewUser): Promise<UserRecord>;
  /**
   * F-05: counts one failed sign-in atomically (one UPDATE … RETURNING, no read-modify-write).
   * A lock that has already expired starts a fresh count at 1. Reaching `maxAttempts` sets `lockedUntil`.
   */
  registerFailedLogin(userId: string, rule: FailedLoginRule): Promise<FailedLoginState>;
  recordSuccessfulLogin(userId: string, at: Date): Promise<void>;
  setPassword(userId: string, passwordHash: string): Promise<void>;
  setStatus(userId: string, status: UserStatus): Promise<void>;
  setPhone(userId: string, phoneE164: string | null): Promise<void>;
  setFullName(userId: string, fullName: string): Promise<void>;
  setEmail(userId: string, email: string): Promise<void>;
  setRoles(userId: string, roles: RoleName[], grantedBy: string): Promise<void>;
  setMfa(userId: string, state: Partial<MfaState>): Promise<void>;
  countActiveWithRole(role: RoleName): Promise<number>;
}

export interface SessionRepository {
  create(session: NewSession): Promise<{ id: string }>;
  findByTokenHash(tokenHash: string, now: Date): Promise<SessionRecord | null>;
  revoke(sessionId: string, at: Date): Promise<void>;
  revokeAllForUser(userId: string, at: Date): Promise<void>;
}

export interface AuthTokenRepository {
  create(token: { userId: string; purpose: AuthTokenPurpose; tokenHash: string; expiresAt: Date }): Promise<AuthTokenRecord>;
  findActiveByHash(tokenHash: string, purpose: AuthTokenPurpose, now: Date): Promise<AuthTokenRecord | null>;
  latestActive(userId: string, purpose: AuthTokenPurpose, now: Date): Promise<AuthTokenRecord | null>;
  latestCreatedAt(userId: string, purpose: AuthTokenPurpose): Promise<Date | null>;
  incrementAttempts(id: string): Promise<number>;
  consume(id: string, at: Date): Promise<void>;
  consumeAll(userId: string, purpose: AuthTokenPurpose, at: Date): Promise<void>;
}

export interface PermissionRepository {
  permissionsFor(role: RoleName): Promise<Permission[]>;
}

// ─── Prisma implementations ─────────────────────────────────────────

const userSelect = {
  id: true, email: true, phoneE164: true, fullName: true, passwordHash: true, status: true,
  failedLoginCount: true, lockedUntil: true, mustResetPassword: true, mfaEnabled: true,
  totpSecretEnc: true, mfaLastStep: true, lastLoginAt: true, createdAt: true,
  roles: { select: { role: true }, orderBy: { role: 'asc' } },
} as const satisfies Prisma.UserSelect;

type UserRow = Prisma.UserGetPayload<{ select: typeof userSelect }>;

function toUserRecord(row: UserRow): UserRecord {
  return { ...row, roles: row.roles.map((r: { role: Role }) => r.role) };
}

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly db: DbClient) {}

  async findByEmail(email: string): Promise<UserRecord | null> {
    const row = await this.db.user.findUnique({ where: { email: email.toLowerCase() }, select: userSelect });
    return row ? toUserRecord(row) : null;
  }

  async findByPhone(phoneE164: string): Promise<UserRecord | null> {
    const row = await this.db.user.findUnique({ where: { phoneE164 }, select: userSelect });
    return row ? toUserRecord(row) : null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    const row = await this.db.user.findUnique({ where: { id }, select: userSelect });
    return row ? toUserRecord(row) : null;
  }

  async list({ page, limit, role, status, search }: UserFilter): Promise<Page<UserRecord>> {
    const where: Prisma.UserWhereInput = {
      ...(role ? { roles: { some: { role } } } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? { OR: [{ fullName: { contains: search, mode: 'insensitive' } }, { email: { contains: search, mode: 'insensitive' } }] }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.user.findMany({ where, select: userSelect, orderBy: { fullName: 'asc' }, skip: (page - 1) * limit, take: limit }),
      this.db.user.count({ where }),
    ]);
    return { items: rows.map(toUserRecord), total, page, limit };
  }

  async create(user: NewUser): Promise<UserRecord> {
    const row = await this.db.user.create({
      data: {
        email: user.email?.toLowerCase() ?? null,
        phoneE164: user.phoneE164,
        fullName: user.fullName,
        status: user.status,
        roles: { create: user.roles.map((role) => ({ role, grantedBy: user.grantedBy })) },
      },
      select: userSelect,
    });
    return toUserRecord(row);
  }

  async registerFailedLogin(userId: string, { now, maxAttempts, lockUntil }: FailedLoginRule): Promise<FailedLoginState> {
    const at = now.toISOString();
    const until = lockUntil.toISOString();
    // The "lock expired" test is repeated because every SET expression sees the old row.
    const rows = await this.db.$queryRaw<FailedLoginState[]>`
      UPDATE users SET
        failed_login_count = CASE WHEN locked_until <= ${at}::timestamptz THEN 1 ELSE failed_login_count + 1 END,
        locked_until = CASE
          WHEN (CASE WHEN locked_until <= ${at}::timestamptz THEN 1 ELSE failed_login_count + 1 END) >= ${maxAttempts}
            THEN GREATEST(locked_until, ${until}::timestamptz)
          WHEN locked_until <= ${at}::timestamptz THEN NULL
          ELSE locked_until END,
        updated_at = ${at}::timestamptz
      WHERE id = ${userId}::uuid
      RETURNING failed_login_count AS "failedLoginCount", locked_until AS "lockedUntil"`;
    const row = rows[0];
    if (!row) throw new Error(`User ${userId} not found`);
    return row;
  }

  async recordSuccessfulLogin(userId: string, at: Date): Promise<void> {
    await this.db.user.update({ where: { id: userId }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: at } });
  }

  async setPassword(userId: string, passwordHash: string): Promise<void> {
    await this.db.user.update({
      where: { id: userId },
      data: { passwordHash, mustResetPassword: false, failedLoginCount: 0, lockedUntil: null },
    });
  }

  async setStatus(userId: string, status: UserStatus): Promise<void> {
    await this.db.user.update({ where: { id: userId }, data: { status } });
  }

  async setEmail(userId: string, email: string): Promise<void> {
    await this.db.user.update({ where: { id: userId }, data: { email } });
  }

  async setFullName(userId: string, fullName: string): Promise<void> {
    await this.db.user.update({ where: { id: userId }, data: { fullName } });
  }

  async setPhone(userId: string, phoneE164: string | null): Promise<void> {
    await this.db.user.update({ where: { id: userId }, data: { phoneE164 } });
  }

  async setRoles(userId: string, roles: RoleName[], grantedBy: string): Promise<void> {
    await this.db.userRole.deleteMany({ where: { userId, role: { notIn: roles } } });
    await this.db.userRole.createMany({
      data: roles.map((role) => ({ userId, role, grantedBy })),
      skipDuplicates: true,
    });
  }

  async setMfa(userId: string, state: Partial<MfaState>): Promise<void> {
    await this.db.user.update({
      where: { id: userId },
      data: {
        ...(state.totpSecretEnc !== undefined ? { totpSecretEnc: state.totpSecretEnc ? Buffer.from(state.totpSecretEnc) : null } : {}),
        ...(state.mfaEnabled !== undefined ? { mfaEnabled: state.mfaEnabled } : {}),
        ...(state.mfaLastStep !== undefined ? { mfaLastStep: state.mfaLastStep } : {}),
      },
    });
  }

  countActiveWithRole(role: RoleName): Promise<number> {
    return this.db.user.count({ where: { status: 'ACTIVE', roles: { some: { role } } } });
  }
}

export class PrismaSessionRepository implements SessionRepository {
  constructor(private readonly db: DbClient) {}

  async create(session: NewSession): Promise<{ id: string }> {
    return this.db.authSession.create({
      data: {
        userId: session.userId,
        tokenHash: session.tokenHash,
        activeRole: session.activeRole,
        expiresAt: session.expiresAt,
        ip: session.ip ?? null,
        userAgent: session.userAgent?.slice(0, 500) ?? null,
      },
      select: { id: true },
    });
  }

  async findByTokenHash(tokenHash: string, now: Date): Promise<SessionRecord | null> {
    return this.db.authSession.findFirst({
      where: { tokenHash, revokedAt: null, expiresAt: { gt: now } },
      select: {
        id: true, userId: true, activeRole: true, expiresAt: true,
        user: { select: { id: true, status: true, mfaEnabled: true } },
      },
    });
  }

  async revoke(sessionId: string, at: Date): Promise<void> {
    await this.db.authSession.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: at } });
  }

  async revokeAllForUser(userId: string, at: Date): Promise<void> {
    await this.db.authSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: at } });
  }
}

const tokenSelect = { id: true, userId: true, purpose: true, tokenHash: true, expiresAt: true, attempts: true, createdAt: true } as const;

export class PrismaAuthTokenRepository implements AuthTokenRepository {
  constructor(private readonly db: DbClient) {}

  create(token: { userId: string; purpose: AuthTokenPurpose; tokenHash: string; expiresAt: Date }): Promise<AuthTokenRecord> {
    return this.db.authToken.create({ data: token, select: tokenSelect });
  }

  findActiveByHash(tokenHash: string, purpose: AuthTokenPurpose, now: Date): Promise<AuthTokenRecord | null> {
    return this.db.authToken.findFirst({ where: { tokenHash, purpose, consumedAt: null, expiresAt: { gt: now } }, select: tokenSelect });
  }

  latestActive(userId: string, purpose: AuthTokenPurpose, now: Date): Promise<AuthTokenRecord | null> {
    return this.db.authToken.findFirst({
      where: { userId, purpose, consumedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
      select: tokenSelect,
    });
  }

  async latestCreatedAt(userId: string, purpose: AuthTokenPurpose): Promise<Date | null> {
    const row = await this.db.authToken.findFirst({ where: { userId, purpose }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
    return row?.createdAt ?? null;
  }

  async incrementAttempts(id: string): Promise<number> {
    const row = await this.db.authToken.update({ where: { id }, data: { attempts: { increment: 1 } }, select: { attempts: true } });
    return row.attempts;
  }

  async consume(id: string, at: Date): Promise<void> {
    await this.db.authToken.updateMany({ where: { id, consumedAt: null }, data: { consumedAt: at } });
  }

  async consumeAll(userId: string, purpose: AuthTokenPurpose, at: Date): Promise<void> {
    await this.db.authToken.updateMany({ where: { userId, purpose, consumedAt: null }, data: { consumedAt: at } });
  }
}

export class PrismaPermissionRepository implements PermissionRepository {
  constructor(private readonly db: DbClient) {}

  async permissionsFor(role: RoleName): Promise<Permission[]> {
    const rows = await this.db.rolePermission.findMany({ where: { role }, select: { permission: true } });
    return rows.map((r) => r.permission as Permission);
  }
}

/**
 * Decorator that caches role permissions for a short time. Adds caching without
 * changing the underlying repository or its callers (open/closed principle).
 */
export class CachedPermissionRepository implements PermissionRepository {
  private readonly cache = new Map<RoleName, { value: Permission[]; expiresAt: number }>();

  constructor(
    private readonly inner: PermissionRepository,
    private readonly ttlMs = 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  async permissionsFor(role: RoleName): Promise<Permission[]> {
    const hit = this.cache.get(role);
    if (hit && hit.expiresAt > this.now()) return hit.value;
    const value = await this.inner.permissionsFor(role);
    this.cache.set(role, { value, expiresAt: this.now() + this.ttlMs });
    return value;
  }
}
