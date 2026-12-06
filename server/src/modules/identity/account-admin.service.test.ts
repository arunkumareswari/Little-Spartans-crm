import { beforeEach, describe, expect, it } from 'vitest';
import { FakeUnitOfWork, identityWorld, makeUser } from '../../../test/fakes.js';
import { BusinessRuleError, ConflictError, InvalidTokenError, ValidationError } from '../../core/errors.js';
import { AccountService } from './account.service.js';
import { UserAdminService } from './user-admin.service.js';

const ADMIN_CTX = (id: string) => ({ userId: id, role: 'ADMIN' as const });
const CONFIRM = { confirm: true as const, reason: 'Left the academy' };
const STRONG = 'a long enough passphrase';

function setup() {
  const world = identityWorld();
  const admin = makeUser({ email: 'admin@example.com' });
  world.users.users.push(admin);
  const accounts = new AccountService({ ...world, appBaseUrl: 'https://app.example.com' });
  const uow = new FakeUnitOfWork({ users: world.users, sessions: world.sessions, audit: world.audit });
  const admins = new UserAdminService({ uow, accounts, clock: world.clock });
  return { ...world, admin, accounts, admins };
}

const tokenFrom = (url: string) => url.split('#token=')[1]!;

describe('Staff invites', () => {
  let ctx: ReturnType<typeof setup>;
  beforeEach(() => {
    ctx = setup();
  });

  it('creates an INVITED user and a link with the token in the URL fragment', async () => {
    const { user, inviteUrl } = await ctx.admins.invite(ADMIN_CTX(ctx.admin.id), { email: 'Coach@Example.com', fullName: 'Karthik', roles: ['COACH'] });
    expect(user).toMatchObject({ email: 'coach@example.com', status: 'INVITED', roles: ['COACH'] });
    expect(inviteUrl).toMatch(/^https:\/\/app\.example\.com\/accept-invite#token=[\w-]{43}$/);
    expect(ctx.notifier.last('LOGIN_INVITE')).toMatchObject({ channel: 'EMAIL', to: 'coach@example.com' });
    expect(ctx.audit.actions()).toContain('user.invite');
  });

  it('rejects duplicate emails', async () => {
    await expect(ctx.admins.invite(ADMIN_CTX(ctx.admin.id), { email: 'admin@example.com', fullName: 'X Y', roles: ['COACH'] })).rejects.toBeInstanceOf(ConflictError);
  });

  it('accepting sets the password, activates the account and burns the link', async () => {
    const { user, inviteUrl } = await ctx.admins.invite(ADMIN_CTX(ctx.admin.id), { email: 'coach@example.com', fullName: 'Karthik', roles: ['COACH'] });
    const token = tokenFrom(inviteUrl);
    expect(await ctx.accounts.inspectInvite(token)).toEqual({ fullName: 'Karthik', email: 'coach@example.com' });

    await expect(ctx.accounts.acceptInvite(token, 'short', {})).rejects.toBeInstanceOf(ValidationError);
    await expect(ctx.accounts.acceptInvite(token, 'coach-is-my-password', {})).rejects.toBeInstanceOf(ValidationError); // contains email name
    await ctx.accounts.acceptInvite(token, STRONG, {});

    const stored = (await ctx.users.findById(user.id))!;
    expect(stored).toMatchObject({ status: 'ACTIVE', passwordHash: `hashed:${STRONG}` });
    await expect(ctx.accounts.acceptInvite(token, STRONG, {})).rejects.toBeInstanceOf(InvalidTokenError);
  });

  it('a resent invite replaces the old link; links expire after 72 hours', async () => {
    const { user, inviteUrl } = await ctx.admins.invite(ADMIN_CTX(ctx.admin.id), { email: 'coach@example.com', fullName: 'Karthik', roles: ['COACH'] });
    const { inviteUrl: second } = await ctx.admins.resendInvite(ADMIN_CTX(ctx.admin.id), user.id);
    await expect(ctx.accounts.inspectInvite(tokenFrom(inviteUrl))).rejects.toBeInstanceOf(InvalidTokenError);
    ctx.clock.advanceMinutes(72 * 60 + 1);
    await expect(ctx.accounts.inspectInvite(tokenFrom(second))).rejects.toBeInstanceOf(InvalidTokenError);
  });
});

describe('Password reset', () => {
  it('sends a 30-minute link, resets the password and signs out every session', async () => {
    const ctx = setup();
    await ctx.issuer.issue(ctx.admin, 'password', {});
    await ctx.accounts.forgotPassword('admin@example.com', {});
    const link = ctx.notifier.last('PASSWORD_RESET')!.params.link!;
    expect(link).toMatch(/\/reset-password#token=/);

    await ctx.accounts.resetPassword(tokenFrom(link), STRONG, {});
    expect(ctx.admin.passwordHash).toBe(`hashed:${STRONG}`);
    expect(ctx.sessions.activeFor(ctx.admin.id)).toHaveLength(0);
    await expect(ctx.accounts.resetPassword(tokenFrom(link), STRONG, {})).rejects.toBeInstanceOf(InvalidTokenError);
  });

  it('says nothing for unknown emails', async () => {
    const ctx = setup();
    await ctx.accounts.forgotPassword('nobody@example.com', {});
    expect(ctx.notifier.sent).toHaveLength(0);
  });
});

describe('UserAdminService safety rules', () => {
  let ctx: ReturnType<typeof setup>;
  beforeEach(() => {
    ctx = setup();
  });

  it('never leaves the academy without an active admin', async () => {
    const other = makeUser({ email: 'second@example.com' });
    ctx.users.users.push(other);
    await ctx.admins.update(ADMIN_CTX(ctx.admin.id), other.id, { status: 'SUSPENDED' }, CONFIRM);
    // Now ctx.admin is the last admin; another admin (suspended) cannot demote them, and they cannot demote themselves.
    await expect(ctx.admins.update(ADMIN_CTX(ctx.admin.id), ctx.admin.id, { roles: ['COACH'] }, CONFIRM)).rejects.toThrow(BusinessRuleError);
  });

  it('blocks the last admin from being suspended by anyone', async () => {
    const coachAdmin = makeUser({ email: 'boss@example.com', roles: ['ADMIN'], status: 'SUSPENDED' });
    ctx.users.users.push(coachAdmin);
    const err = await ctx.admins.update(ADMIN_CTX(coachAdmin.id), ctx.admin.id, { status: 'SUSPENDED' }, CONFIRM).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: 'LAST_ADMIN' });
  });

  it('suspending or resetting 2FA signs the person out everywhere and is audited with the reason', async () => {
    const coach = makeUser({ email: 'coach@example.com', roles: ['COACH'], mfaEnabled: true });
    ctx.users.users.push(coach);
    await ctx.issuer.issue(coach, 'password', {});

    await ctx.admins.update(ADMIN_CTX(ctx.admin.id), coach.id, { resetMfa: true }, CONFIRM);
    expect(coach.mfaEnabled).toBe(false);
    expect(ctx.sessions.activeFor(coach.id)).toHaveLength(0);

    await ctx.admins.update(ADMIN_CTX(ctx.admin.id), coach.id, { status: 'SUSPENDED' }, CONFIRM);
    expect(ctx.audit.entries.at(-1)).toMatchObject({ action: 'user.update', reason: 'Left the academy', before: { status: 'ACTIVE' }, after: { status: 'SUSPENDED' } });
  });

  it('reactivating someone who never accepted their invite leaves them invited', async () => {
    const invited = makeUser({ email: 'n@example.com', roles: ['COACH'], status: 'SUSPENDED', passwordHash: null });
    ctx.users.users.push(invited);
    const after = await ctx.admins.update(ADMIN_CTX(ctx.admin.id), invited.id, { status: 'ACTIVE' }, CONFIRM);
    expect(after.status).toBe('INVITED');
  });

  it('does not let admins change parent roles or activate invites by hand', async () => {
    const parent = makeUser({ email: 'p@example.com', roles: ['PARENT'] });
    const invited = makeUser({ email: 'i@example.com', roles: ['COACH'], status: 'INVITED' });
    ctx.users.users.push(parent, invited);
    await expect(ctx.admins.update(ADMIN_CTX(ctx.admin.id), parent.id, { roles: ['COACH'] }, CONFIRM)).rejects.toMatchObject({ code: 'PARENT_ROLES' });
    await expect(ctx.admins.update(ADMIN_CTX(ctx.admin.id), invited.id, { status: 'ACTIVE' }, CONFIRM)).rejects.toMatchObject({ code: 'INVITE_PENDING' });
  });
});
