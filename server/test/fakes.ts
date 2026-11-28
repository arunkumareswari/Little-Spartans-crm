import type { Clock } from '../src/core/context.js';
import type { Permission, RoleName } from '../src/core/permissions.js';
import type { PasswordHasher } from '../src/lib/password-hasher.js';
import type { AuditEntry, AuditRepository } from '../src/modules/audit/audit.repository.js';
import type {
  NewSession,
  PermissionRepository,
  SessionRecord,
  SessionRepository,
  UserRecord,
  UserRepository,
} from '../src/modules/identity/identity.repository.js';

/** In-memory fakes: let us unit-test services without a database (thanks to DIP). */

export class FakeClock implements Clock {
  constructor(public current = new Date('2026-12-01T04:30:00Z')) {}
  now(): Date {
    return new Date(this.current);
  }
  advanceMinutes(minutes: number): void {
    this.current = new Date(this.current.getTime() + minutes * 60_000);
  }
}

export class PlainTextHasher implements PasswordHasher {
  async hash(plain: string): Promise<string> {
    return `hashed:${plain}`;
  }
  async verify(hash: string, plain: string): Promise<boolean> {
    return hash === `hashed:${plain}`;
  }
}

export class InMemoryAudit implements AuditRepository {
  entries: AuditEntry[] = [];
  async append(entry: AuditEntry): Promise<void> {
    this.entries.push(entry);
  }
  actions(): string[] {
    return this.entries.map((e) => e.action);
  }
}

export class InMemoryUsers implements UserRepository {
  constructor(public users: UserRecord[] = []) {}
  async findByEmail(email: string) {
    return this.users.find((u) => u.email === email) ?? null;
  }
  async findById(id: string) {
    return this.users.find((u) => u.id === id) ?? null;
  }
  async recordFailedLogin(userId: string, failedLoginCount: number, lockedUntil: Date | null) {
    Object.assign(this.users.find((u) => u.id === userId)!, { failedLoginCount, lockedUntil });
  }
  async recordSuccessfulLogin(userId: string) {
    Object.assign(this.users.find((u) => u.id === userId)!, { failedLoginCount: 0, lockedUntil: null });
  }
}

export class InMemorySessions implements SessionRepository {
  sessions: (NewSession & { id: string; revokedAt: Date | null })[] = [];
  constructor(private readonly users: InMemoryUsers) {}
  async create(session: NewSession) {
    const id = `session-${this.sessions.length + 1}`;
    this.sessions.push({ ...session, id, revokedAt: null });
    return { id };
  }
  async findByTokenHash(tokenHash: string, now: Date): Promise<SessionRecord | null> {
    const s = this.sessions.find((x) => x.tokenHash === tokenHash && !x.revokedAt && x.expiresAt > now);
    if (!s) return null;
    const user = (await this.users.findById(s.userId))!;
    return { id: s.id, userId: s.userId, activeRole: s.activeRole, expiresAt: s.expiresAt, user: { id: user.id, status: user.status } };
  }
  async revoke(sessionId: string, at: Date) {
    const s = this.sessions.find((x) => x.id === sessionId);
    if (s) s.revokedAt = at;
  }
}

export class StaticPermissions implements PermissionRepository {
  constructor(private readonly map: Partial<Record<RoleName, Permission[]>>) {}
  async permissionsFor(role: RoleName) {
    return this.map[role] ?? [];
  }
}

export function makeUser(overrides: Partial<UserRecord> = {}): UserRecord {
  return {
    id: 'user-1',
    email: 'admin@example.com',
    fullName: 'Test Admin',
    passwordHash: 'hashed:correct horse battery',
    status: 'ACTIVE',
    roles: ['ADMIN'],
    failedLoginCount: 0,
    lockedUntil: null,
    mustResetPassword: false,
    mfaEnabled: false,
    ...overrides,
  };
}
