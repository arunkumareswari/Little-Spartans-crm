import { randomBytes } from 'node:crypto';
import type { AuthTokenPurpose, UserStatus } from '@prisma/client';
import type { Clock } from '../src/core/context.js';
import type { Permission, RoleName } from '../src/core/permissions.js';
import type { UnitOfWork } from '../src/db/unit-of-work.js';
import type { FileStore } from '../src/integrations/file-store.js';
import { MemoryNotifier } from '../src/integrations/notifier.js';
import { AesGcmFieldCipher } from '../src/lib/field-crypto.js';
import type { PasswordHasher } from '../src/lib/password-hasher.js';
import { TokenHasher } from '../src/lib/token-hasher.js';
import type { AuditEntry, AuditRepository } from '../src/modules/audit/audit.repository.js';
import { AccessGatePolicy } from '../src/modules/identity/access-gate.policy.js';
import type {
  AuthTokenRecord,
  AuthTokenRepository,
  MfaState,
  NewSession,
  FailedLoginRule,
  NewUser,
  PermissionRepository,
  SessionRecord,
  SessionRepository,
  UserFilter,
  UserRecord,
  UserRepository,
} from '../src/modules/identity/identity.repository.js';
import { LoginGuard } from '../src/modules/identity/login-guard.js';
import { SessionIssuer } from '../src/modules/identity/session-issuer.js';
import type { LegalDocument, LegalRepository } from '../src/modules/legal/legal.repository.js';

/** In-memory fakes: let us unit-test services without a database (thanks to DIP). */

export const TEST_AUTH_SECRET = 'test-only-auth-secret-0123456789abcdef';
export const TEST_FIELD_KEY = Buffer.alloc(32, 7).toString('base64');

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

let seq = 0;
const nextId = (prefix: string) => `${prefix}-${++seq}`;

export function makeUser(overrides: Partial<UserRecord> = {}): UserRecord {
  return {
    id: nextId('user'),
    email: 'admin@example.com',
    phoneE164: null,
    fullName: 'Test Admin',
    passwordHash: 'hashed:correct horse battery',
    status: 'ACTIVE',
    roles: ['ADMIN'],
    failedLoginCount: 0,
    lockedUntil: null,
    mustResetPassword: false,
    mfaEnabled: false,
    totpSecretEnc: null,
    mfaLastStep: null,
    lastLoginAt: null,
    createdAt: new Date('2026-11-01T00:00:00Z'),
    ...overrides,
  };
}

export class InMemoryUsers implements UserRepository {
  constructor(public users: UserRecord[] = []) {}
  private get(id: string): UserRecord {
    return this.users.find((u) => u.id === id)!;
  }
  async findByEmail(email: string) {
    return this.users.find((u) => u.email === email) ?? null;
  }
  async findByPhone(phone: string) {
    return this.users.find((u) => u.phoneE164 === phone) ?? null;
  }
  async findById(id: string) {
    const u = this.users.find((x) => x.id === id);
    return u ? { ...u, roles: [...u.roles] } : null;
  }
  async list(filter: UserFilter) {
    const items = this.users.filter((u) => (!filter.role || u.roles.includes(filter.role)) && (!filter.status || u.status === filter.status));
    return { items, total: items.length, page: filter.page, limit: filter.limit };
  }
  async create(user: NewUser) {
    const record = makeUser({ ...user, passwordHash: null });
    this.users.push(record);
    return record;
  }
  async registerFailedLogin(userId: string, { now, maxAttempts, lockUntil }: FailedLoginRule) {
    const user = this.get(userId);
    const expired = user.lockedUntil !== null && user.lockedUntil <= now;
    const failedLoginCount = expired ? 1 : user.failedLoginCount + 1;
    const lockedUntil = failedLoginCount >= maxAttempts
      ? new Date(Math.max(user.lockedUntil?.getTime() ?? 0, lockUntil.getTime()))
      : expired ? null : user.lockedUntil;
    Object.assign(user, { failedLoginCount, lockedUntil });
    return { failedLoginCount, lockedUntil };
  }
  async recordSuccessfulLogin(userId: string, at: Date) {
    Object.assign(this.get(userId), { failedLoginCount: 0, lockedUntil: null, lastLoginAt: at });
  }
  async setPassword(userId: string, passwordHash: string) {
    Object.assign(this.get(userId), { passwordHash, failedLoginCount: 0, lockedUntil: null });
  }
  async setStatus(userId: string, status: UserStatus) {
    this.get(userId).status = status;
  }
  async setEmail(userId: string, email: string) {
    this.get(userId).email = email;
  }
  async setFullName(userId: string, fullName: string) {
    this.get(userId).fullName = fullName;
  }
  async setPhone(userId: string, phoneE164: string) {
    this.get(userId).phoneE164 = phoneE164;
  }
  async setRoles(userId: string, roles: RoleName[]) {
    this.get(userId).roles = [...roles];
  }
  async setMfa(userId: string, state: Partial<MfaState>) {
    Object.assign(this.get(userId), state);
  }
  async countActiveWithRole(role: RoleName) {
    return this.users.filter((u) => u.status === 'ACTIVE' && u.roles.includes(role)).length;
  }
}

export class InMemorySessions implements SessionRepository {
  sessions: (NewSession & { id: string; revokedAt: Date | null })[] = [];
  constructor(private readonly users: InMemoryUsers) {}
  async create(session: NewSession) {
    const id = nextId('session');
    this.sessions.push({ ...session, id, revokedAt: null });
    return { id };
  }
  async findByTokenHash(tokenHash: string, now: Date): Promise<SessionRecord | null> {
    const s = this.sessions.find((x) => x.tokenHash === tokenHash && !x.revokedAt && x.expiresAt > now);
    if (!s) return null;
    const user = (await this.users.findById(s.userId))!;
    return { id: s.id, userId: s.userId, activeRole: s.activeRole, expiresAt: s.expiresAt, user: { id: user.id, status: user.status, mfaEnabled: user.mfaEnabled } };
  }
  async revoke(sessionId: string, at: Date) {
    const s = this.sessions.find((x) => x.id === sessionId);
    if (s) s.revokedAt = at;
  }
  async revokeAllForUser(userId: string, at: Date) {
    for (const s of this.sessions) if (s.userId === userId && !s.revokedAt) s.revokedAt = at;
  }
  activeFor(userId: string) {
    return this.sessions.filter((s) => s.userId === userId && !s.revokedAt);
  }
}

export class InMemoryTokens implements AuthTokenRepository {
  tokens: (AuthTokenRecord & { consumedAt: Date | null })[] = [];
  constructor(private readonly clock: Clock) {}
  async create(token: { userId: string; purpose: AuthTokenPurpose; tokenHash: string; expiresAt: Date }) {
    const record = { ...token, id: nextId('token'), attempts: 0, createdAt: this.clock.now(), consumedAt: null };
    this.tokens.push(record);
    return record;
  }
  private active(now: Date) {
    return this.tokens.filter((t) => !t.consumedAt && t.expiresAt > now);
  }
  async findActiveByHash(tokenHash: string, purpose: AuthTokenPurpose, now: Date) {
    return this.active(now).find((t) => t.tokenHash === tokenHash && t.purpose === purpose) ?? null;
  }
  async latestActive(userId: string, purpose: AuthTokenPurpose, now: Date) {
    return this.active(now).filter((t) => t.userId === userId && t.purpose === purpose).at(-1) ?? null;
  }
  async latestCreatedAt(userId: string, purpose: AuthTokenPurpose) {
    return this.tokens.filter((t) => t.userId === userId && t.purpose === purpose).at(-1)?.createdAt ?? null;
  }
  async incrementAttempts(id: string) {
    const t = this.tokens.find((x) => x.id === id)!;
    return ++t.attempts;
  }
  async consume(id: string, at: Date) {
    const t = this.tokens.find((x) => x.id === id);
    if (t && !t.consumedAt) t.consumedAt = at;
  }
  async consumeAll(userId: string, purpose: AuthTokenPurpose, at: Date) {
    for (const t of this.tokens) if (t.userId === userId && t.purpose === purpose && !t.consumedAt) t.consumedAt = at;
  }
}

export class InMemoryLegal implements LegalRepository {
  docs: LegalDocument[] = [];
  acceptances: { userId: string; legalDocumentId: string }[] = [];
  async publish(input: Omit<LegalDocument, 'id' | 'publishedAt' | 'createdAt'>, at: Date) {
    const doc = { ...input, id: nextId('doc'), publishedAt: at, createdAt: at };
    this.docs.push(doc);
    return doc;
  }
  async findById(id: string) {
    return this.docs.find((d) => d.id === id) ?? null;
  }
  async findVersion(type: LegalDocument['type'], version: string) {
    return this.docs.find((d) => d.type === type && d.version === version) ?? null;
  }
  async list() {
    return this.docs;
  }
  async latestOf(types: LegalDocument['type'][]) {
    return types.map((t) => this.docs.filter((d) => d.type === t).at(-1)).filter((d): d is LegalDocument => !!d);
  }
  async listAcceptances() {
    return [];
  }
  async acceptedIds(userId: string, ids: string[]) {
    return new Set(this.acceptances.filter((a) => a.userId === userId && ids.includes(a.legalDocumentId)).map((a) => a.legalDocumentId));
  }
  async accept(input: { userId: string; legalDocumentId: string }) {
    this.acceptances.push(input);
  }
}

export class StaticPermissions implements PermissionRepository {
  constructor(private readonly map: Partial<Record<RoleName, Permission[]>>) {}
  async permissionsFor(role: RoleName) {
    return this.map[role] ?? [];
  }
}

/** Unit of work over in-memory repositories (no real transaction needed). */
export class FakeUnitOfWork<R> implements UnitOfWork<R> {
  constructor(readonly repos: R) {}
  run<T>(work: (repos: R) => Promise<T>): Promise<T> {
    return work(this.repos);
  }
}

/** A complete in-memory identity world for service unit tests. */
export function identityWorld(users: UserRecord[] = [], mfaRequiredRoles: RoleName[] = []) {
  const clock = new FakeClock();
  const userRepo = new InMemoryUsers(users);
  const sessions = new InMemorySessions(userRepo);
  const tokens = new InMemoryTokens(clock);
  const audit = new InMemoryAudit();
  const legal = new InMemoryLegal();
  const notifier = new MemoryNotifier();
  const hasher = new PlainTextHasher();
  const tokenHasher = new TokenHasher(TEST_AUTH_SECRET);
  const cipher = new AesGcmFieldCipher(randomBytes(32).toString('base64'));
  const guard = new LoginGuard({ users: userRepo, audit, clock }, { maxFailedAttempts: 3, lockoutMinutes: 15 });
  const issuer = new SessionIssuer({ sessions, users: userRepo, audit, clock }, { staff: 12, parent: 720 });
  const gates = new AccessGatePolicy(legal, mfaRequiredRoles);
  return { clock, users: userRepo, sessions, tokens, audit, legal, notifier, hasher, tokenHasher, cipher, guard, issuer, gates };
}

/** Files kept in memory, so tests never touch the disk. */
export class MemoryFileStore implements FileStore {
  readonly files = new Map<string, Buffer>();
  async save(key: string, data: Buffer): Promise<void> {
    this.files.set(key, data);
  }
  async read(key: string): Promise<Buffer | null> {
    return this.files.get(key) ?? null;
  }
}
