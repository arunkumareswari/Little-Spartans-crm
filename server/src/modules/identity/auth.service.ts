import type { AccessGate, AuthContext, Clock } from '../../core/context.js';
import { InvalidCodeError, InvalidCredentialsError, UnauthenticatedError } from '../../core/errors.js';
import type { Permission, RoleName } from '../../core/permissions.js';
import type { FieldCipher } from '../../lib/field-crypto.js';
import type { PasswordHasher } from '../../lib/password-hasher.js';
import { randomLinkToken, type TokenHasher } from '../../lib/token-hasher.js';
import { hashToken } from '../../lib/tokens.js';
import { verifyTotp } from '../../lib/totp.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { AccessGatePolicy } from './access-gate.policy.js';
import type {
  AuthTokenRepository,
  PermissionRepository,
  SessionRepository,
  UserRecord,
  UserRepository,
} from './identity.repository.js';
import type { LoginGuard, RequestMeta } from './login-guard.js';
import type { IssuedSession, SessionIssuer } from './session-issuer.js';

export type { RequestMeta } from './login-guard.js';
export { pickDefaultRole } from './session-issuer.js';

export interface AuthServiceDeps {
  users: UserRepository;
  sessions: SessionRepository;
  tokens: AuthTokenRepository;
  permissions: PermissionRepository;
  audit: AuditRepository;
  hasher: PasswordHasher;
  tokenHasher: TokenHasher;
  cipher: FieldCipher;
  guard: LoginGuard;
  issuer: SessionIssuer;
  gates: AccessGatePolicy;
  clock: Clock;
}

export interface CurrentUser {
  id: string;
  email: string | null;
  phoneE164: string | null;
  fullName: string;
  roles: RoleName[];
  activeRole: RoleName;
  permissions: Permission[];
  mfaEnabled: boolean;
  gates: AccessGate[];
}

export type LoginResult =
  | { status: 'AUTHENTICATED'; session: IssuedSession; userId: string }
  | { status: 'MFA_REQUIRED'; challengeToken: string; expiresAt: Date };

const MFA_CHALLENGE_MINUTES = 5;
const MAX_CODE_ATTEMPTS = 5;

/** Password sign-in (with TOTP second step when enabled) and session resolution. */
export class AuthService {
  private dummyHash: Promise<string> | null = null;

  constructor(private readonly deps: AuthServiceDeps) {}

  async login(email: string, password: string, meta: RequestMeta): Promise<LoginResult> {
    const { users, hasher, guard, audit } = this.deps;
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

    guard.assertNotLocked(user);
    if (!(await hasher.verify(user.passwordHash, password))) {
      await guard.registerFailure(user, 'password', meta);
      throw new InvalidCredentialsError();
    }

    if (user.mfaEnabled && user.status === 'ACTIVE') return this.startMfaChallenge(user);
    return { status: 'AUTHENTICATED', session: await this.deps.issuer.issue(user, 'password', meta), userId: user.id };
  }

  /** Second step for accounts with an authenticator app. */
  async verifyMfaChallenge(challengeToken: string, code: string, meta: RequestMeta): Promise<{ session: IssuedSession; userId: string }> {
    const { tokens, users, tokenHasher, clock, guard } = this.deps;
    const now = clock.now();
    const challenge = await tokens.findActiveByHash(tokenHasher.hash('MFA_CHALLENGE', challengeToken), 'MFA_CHALLENGE', now);
    if (!challenge) throw new UnauthenticatedError('Your sign-in expired. Please sign in again.');
    const user = await users.findById(challenge.userId);
    if (!user || !user.totpSecretEnc) throw new UnauthenticatedError();
    guard.assertNotLocked(user);

    const step = verifyTotp(this.deps.cipher.decrypt(user.totpSecretEnc), code.trim(), now, user.mfaLastStep);
    if (step === null) {
      const attempts = await tokens.incrementAttempts(challenge.id);
      if (attempts >= MAX_CODE_ATTEMPTS) await tokens.consume(challenge.id, now);
      await guard.registerFailure(user, 'totp', meta);
      throw new InvalidCodeError('That code is not right. Check the time on your phone and try the latest code.');
    }

    await tokens.consume(challenge.id, now);
    await users.setMfa(user.id, { mfaLastStep: step });
    return { session: await this.deps.issuer.issue(user, 'password+totp', meta), userId: user.id };
  }

  /** Resolves a raw session token into an authenticated context, or throws. */
  async authenticate(token: string, meta: RequestMeta = {}): Promise<AuthContext> {
    const session = await this.deps.sessions.findByTokenHash(hashToken(token), this.deps.clock.now());
    if (!session || session.user.status !== 'ACTIVE') throw new UnauthenticatedError();
    const [permissions, gates] = await Promise.all([
      this.deps.permissions.permissionsFor(session.activeRole),
      this.deps.gates.gatesFor(session.user, session.activeRole),
    ]);
    return {
      userId: session.userId,
      sessionId: session.id,
      role: session.activeRole,
      permissions: new Set(permissions),
      gates,
      ip: meta.ip,
      requestId: meta.requestId,
    };
  }

  async logout(auth: AuthContext): Promise<void> {
    await this.deps.sessions.revoke(auth.sessionId, this.deps.clock.now());
    await this.deps.audit.append(auditFrom(auth, { action: 'auth.logout', entityType: 'auth_session', entityId: auth.sessionId }));
  }

  async currentUser(auth: AuthContext): Promise<CurrentUser> {
    const user = await this.deps.users.findById(auth.userId);
    if (!user) throw new UnauthenticatedError();
    return {
      id: user.id,
      email: user.email,
      phoneE164: user.phoneE164,
      fullName: user.fullName,
      roles: user.roles,
      activeRole: auth.role,
      permissions: [...auth.permissions],
      mfaEnabled: user.mfaEnabled,
      gates: [...auth.gates],
    };
  }

  private async startMfaChallenge(user: UserRecord): Promise<LoginResult> {
    const { tokens, tokenHasher, clock } = this.deps;
    const now = clock.now();
    const challengeToken = randomLinkToken();
    const expiresAt = new Date(now.getTime() + MFA_CHALLENGE_MINUTES * 60_000);
    await tokens.consumeAll(user.id, 'MFA_CHALLENGE', now);
    await tokens.create({ userId: user.id, purpose: 'MFA_CHALLENGE', tokenHash: tokenHasher.hash('MFA_CHALLENGE', challengeToken), expiresAt });
    return { status: 'MFA_REQUIRED', challengeToken, expiresAt };
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.deps.hasher.hash('timing-equaliser-not-a-real-password');
    return this.dummyHash;
  }
}
