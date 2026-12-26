import type { Clock } from '../../core/context.js';
import { InvalidTokenError, ValidationError } from '../../core/errors.js';
import type { Notifier } from '../../integrations/notifier.js';
import { assertPasswordPolicy, PASSWORD_POLICY, type PasswordHasher } from '../../lib/password-hasher.js';
import { randomLinkToken, type TokenHasher } from '../../lib/token-hasher.js';
import type { AuditRepository } from '../audit/audit.repository.js';
import type { AuthTokenRepository, SessionRepository, UserRecord, UserRepository } from './identity.repository.js';
import type { RequestMeta } from './login-guard.js';

const INVITE_HOURS = 72;
const RESET_MINUTES = 30;
const RESET_COOLDOWN_SECONDS = 60;

export interface AccountServiceDeps {
  users: UserRepository;
  tokens: AuthTokenRepository;
  sessions: SessionRepository;
  audit: AuditRepository;
  hasher: PasswordHasher;
  tokenHasher: TokenHasher;
  notifier: Notifier;
  clock: Clock;
  appBaseUrl: string;
  /** Same minimum for every role. Easy-to-guess passwords are always refused. */
  passwordMinLength?: number;
}

/**
 * Self-service account flows driven by single-use links: accepting an invite
 * and resetting a forgotten password. Links carry the token in the URL
 * fragment (#token=…) so it never reaches server logs or Referer headers.
 */
export class AccountService {
  constructor(private readonly deps: AccountServiceDeps) {}

  /** Issues a fresh invite link (older ones stop working) and sends it. Returns the link for the admin to share. */
  /** Ends every invite and password link already sent, e.g. when the email address changes. */
  async revokeLinks(userId: string): Promise<void> {
    const now = this.deps.clock.now();
    await this.deps.tokens.consumeAll(userId, 'INVITE', now);
    await this.deps.tokens.consumeAll(userId, 'PASSWORD_RESET', now);
  }

  async issueInvite(user: UserRecord): Promise<string> {
    const { tokens, tokenHasher, clock, notifier, appBaseUrl } = this.deps;
    const now = clock.now();
    const token = randomLinkToken();
    await tokens.consumeAll(user.id, 'INVITE', now);
    await tokens.create({
      userId: user.id, purpose: 'INVITE', tokenHash: tokenHasher.hash('INVITE', token),
      expiresAt: new Date(now.getTime() + INVITE_HOURS * 3_600_000),
    });
    const link = `${appBaseUrl}/accept-invite#token=${token}`;
    if (user.email) {
      await notifier.send({
        channel: 'EMAIL', to: user.email, template: 'LOGIN_INVITE',
        params: { name: user.fullName, link, hours: String(INVITE_HOURS) }, secretParams: ['link'],
      });
    }
    return link;
  }

  /** A password reset link the Admin can copy and send; also emailed when mail is set up. */
  async issueResetLink(user: UserRecord): Promise<string> {
    const { tokens, tokenHasher, clock, notifier, appBaseUrl } = this.deps;
    const now = clock.now();
    const token = randomLinkToken();
    await tokens.consumeAll(user.id, 'PASSWORD_RESET', now);
    await tokens.create({ userId: user.id, purpose: 'PASSWORD_RESET', tokenHash: tokenHasher.hash('PASSWORD_RESET', token), expiresAt: new Date(now.getTime() + RESET_MINUTES * 60_000) });
    const link = `${appBaseUrl}/reset-password#token=${token}`;
    if (user.email) {
      await notifier.send({ channel: 'EMAIL', to: user.email, template: 'PASSWORD_RESET', params: { name: user.fullName, link, minutes: String(RESET_MINUTES) }, secretParams: ['link'] });
    }
    return link;
  }

  /** Lets the accept-invite page greet the person before they choose a password. */
  async inspectInvite(token: string): Promise<{ fullName: string; email: string | null }> {
    const user = await this.userForToken('INVITE', token);
    return { fullName: user.fullName, email: user.email };
  }

  async acceptInvite(token: string, password: string, meta: RequestMeta): Promise<void> {
    const { users, tokens, hasher, clock, audit } = this.deps;
    const user = await this.userForToken('INVITE', token);
    if (user.status === 'SUSPENDED') throw new InvalidTokenError();
    assertPasswordPolicy(password, user.email, { minLength: this.deps.passwordMinLength ?? PASSWORD_POLICY.minLength });

    await users.setPassword(user.id, await hasher.hash(password));
    if (user.status === 'INVITED') await users.setStatus(user.id, 'ACTIVE');
    await tokens.consumeAll(user.id, 'INVITE', clock.now());
    await audit.append({
      actorUserId: user.id, actorRole: null, action: 'auth.invite_accepted', entityType: 'user', entityId: user.id,
      ip: meta.ip ?? null, requestId: meta.requestId ?? null,
    });
  }

  /** Always succeeds from the caller's point of view, so it can't reveal which emails exist. */
  async forgotPassword(email: string, meta: RequestMeta): Promise<void> {
    const { users, tokens, tokenHasher, clock, notifier, appBaseUrl, audit } = this.deps;
    const user = await users.findByEmail(email.trim().toLowerCase());
    if (!user || user.status !== 'ACTIVE' || !user.email) return;

    const now = clock.now();
    const last = await tokens.latestCreatedAt(user.id, 'PASSWORD_RESET');
    if (last && now.getTime() - last.getTime() < RESET_COOLDOWN_SECONDS * 1000) return;

    const token = randomLinkToken();
    await tokens.consumeAll(user.id, 'PASSWORD_RESET', now);
    await tokens.create({
      userId: user.id, purpose: 'PASSWORD_RESET', tokenHash: tokenHasher.hash('PASSWORD_RESET', token),
      expiresAt: new Date(now.getTime() + RESET_MINUTES * 60_000),
    });
    await notifier.send({
      channel: 'EMAIL', to: user.email, template: 'PASSWORD_RESET',
      params: { name: user.fullName, link: `${appBaseUrl}/reset-password#token=${token}`, minutes: String(RESET_MINUTES) },
      secretParams: ['link'],
    });
    await audit.append({
      actorUserId: user.id, actorRole: null, action: 'auth.password_reset_requested', entityType: 'user', entityId: user.id,
      ip: meta.ip ?? null, requestId: meta.requestId ?? null,
    });
  }

  async resetPassword(token: string, password: string, meta: RequestMeta): Promise<void> {
    const { users, tokens, sessions, hasher, clock, audit } = this.deps;
    const user = await this.userForToken('PASSWORD_RESET', token);
    if (user.status !== 'ACTIVE') throw new InvalidTokenError();
    assertPasswordPolicy(password, user.email, { minLength: this.deps.passwordMinLength ?? PASSWORD_POLICY.minLength });

    const now = clock.now();
    await users.setPassword(user.id, await hasher.hash(password));
    await tokens.consumeAll(user.id, 'PASSWORD_RESET', now);
    await sessions.revokeAllForUser(user.id, now); // sign out everywhere after a reset
    await audit.append({
      actorUserId: user.id, actorRole: null, action: 'auth.password_reset', entityType: 'user', entityId: user.id,
      ip: meta.ip ?? null, requestId: meta.requestId ?? null,
    });
  }

  /** A signed-in person picks a new password. Every session ends, this one too, so they sign in with the new one. */
  async changePassword(userId: string, currentPassword: string, newPassword: string, meta: RequestMeta): Promise<void> {
    const { users, tokens, sessions, hasher, clock, audit } = this.deps;
    const user = await users.findById(userId);
    if (!user?.passwordHash || !(await hasher.verify(user.passwordHash, currentPassword))) {
      throw new ValidationError('Your current password is not right.', [{ path: 'currentPassword', message: 'Your current password is not right.' }]);
    }
    assertPasswordPolicy(newPassword, user.email, { minLength: this.deps.passwordMinLength ?? PASSWORD_POLICY.minLength });

    const now = clock.now();
    await users.setPassword(user.id, await hasher.hash(newPassword));
    await tokens.consumeAll(user.id, 'PASSWORD_RESET', now);
    await sessions.revokeAllForUser(user.id, now);
    await audit.append({
      actorUserId: user.id, actorRole: null, action: 'auth.password_changed', entityType: 'user', entityId: user.id,
      ip: meta.ip ?? null, requestId: meta.requestId ?? null,
    });
  }

  private async userForToken(purpose: 'INVITE' | 'PASSWORD_RESET', token: string): Promise<UserRecord> {
    const { tokens, tokenHasher, users, clock } = this.deps;
    const record = await tokens.findActiveByHash(tokenHasher.hash(purpose, token), purpose, clock.now());
    const user = record ? await users.findById(record.userId) : null;
    if (!user) throw new InvalidTokenError();
    return user;
  }
}
