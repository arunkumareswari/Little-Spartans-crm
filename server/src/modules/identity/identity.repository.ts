import type { Role, UserStatus } from '@prisma/client';
import type { Permission, RoleName } from '../../core/permissions.js';
import type { DbClient } from '../../lib/prisma.js';

// ─── Domain shapes (no Prisma types leak to services) ───────────────

export interface UserRecord {
  id: string;
  email: string | null;
  fullName: string;
  passwordHash: string | null;
  status: UserStatus;
  roles: RoleName[];
  failedLoginCount: number;
  lockedUntil: Date | null;
  mustResetPassword: boolean;
  mfaEnabled: boolean;
}

export interface SessionRecord {
  id: string;
  userId: string;
  activeRole: RoleName;
  expiresAt: Date;
  user: { id: string; status: UserStatus };
}

export interface NewSession {
  userId: string;
  tokenHash: string;
  activeRole: RoleName;
  expiresAt: Date;
  ip?: string | undefined;
  userAgent?: string | undefined;
}

// ─── Contracts ──────────────────────────────────────────────────────

export interface UserRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  recordFailedLogin(userId: string, failedLoginCount: number, lockedUntil: Date | null): Promise<void>;
  recordSuccessfulLogin(userId: string, at: Date): Promise<void>;
}

export interface SessionRepository {
  create(session: NewSession): Promise<{ id: string }>;
  findByTokenHash(tokenHash: string, now: Date): Promise<SessionRecord | null>;
  revoke(sessionId: string, at: Date): Promise<void>;
}

export interface PermissionRepository {
  permissionsFor(role: RoleName): Promise<Permission[]>;
}

// ─── Prisma implementations ─────────────────────────────────────────

const userSelect = {
  id: true,
  email: true,
  fullName: true,
  passwordHash: true,
  status: true,
  failedLoginCount: true,
  lockedUntil: true,
  mustResetPassword: true,
  mfaEnabled: true,
  roles: { select: { role: true } },
} as const;

type UserRow = {
  id: string;
  email: string | null;
  fullName: string;
  passwordHash: string | null;
  status: UserStatus;
  failedLoginCount: number;
  lockedUntil: Date | null;
  mustResetPassword: boolean;
  mfaEnabled: boolean;
  roles: { role: Role }[];
};

function toUserRecord(row: UserRow): UserRecord {
  return { ...row, roles: row.roles.map((r) => r.role) };
}

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly db: DbClient) {}

  async findByEmail(email: string): Promise<UserRecord | null> {
    const row = await this.db.user.findUnique({ where: { email: email.toLowerCase() }, select: userSelect });
    return row ? toUserRecord(row) : null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    const row = await this.db.user.findUnique({ where: { id }, select: userSelect });
    return row ? toUserRecord(row) : null;
  }

  async recordFailedLogin(userId: string, failedLoginCount: number, lockedUntil: Date | null): Promise<void> {
    await this.db.user.update({ where: { id: userId }, data: { failedLoginCount, lockedUntil } });
  }

  async recordSuccessfulLogin(userId: string, at: Date): Promise<void> {
    await this.db.user.update({
      where: { id: userId },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: at },
    });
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
        userAgent: session.userAgent ?? null,
      },
      select: { id: true },
    });
  }

  async findByTokenHash(tokenHash: string, now: Date): Promise<SessionRecord | null> {
    return this.db.authSession.findFirst({
      where: { tokenHash, revokedAt: null, expiresAt: { gt: now } },
      select: {
        id: true,
        userId: true,
        activeRole: true,
        expiresAt: true,
        user: { select: { id: true, status: true } },
      },
    });
  }

  async revoke(sessionId: string, at: Date): Promise<void> {
    await this.db.authSession.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: at } });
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
