import { beforeEach, describe, expect, it } from 'vitest';
import { identityWorld, makeUser, StaticPermissions } from '../../../test/fakes.js';
import { AccountLockedError, ForbiddenError, InvalidCodeError, InvalidCredentialsError, UnauthenticatedError } from '../../core/errors.js';
import { totpCode, totpStep } from '../../lib/totp.js';
import { AuthService, pickDefaultRole } from './auth.service.js';

const PASSWORD = 'correct horse battery';
const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

function setup(options: { mfaEnabled?: boolean; mfaRequired?: boolean } = {}) {
  const world = identityWorld([], options.mfaRequired ? ['ADMIN'] : []);
  const admin = makeUser({ email: 'admin@example.com' });
  world.users.users.push(admin);
  if (options.mfaEnabled) Object.assign(admin, { mfaEnabled: true, totpSecretEnc: world.cipher.encrypt(SECRET) });
  const service = new AuthService({
    ...world,
    permissions: new StaticPermissions({ ADMIN: ['master:write'], COACH: ['attendance:mark'] }),
  });
  return { ...world, admin, service };
}

describe('AuthService: password login', () => {
  let ctx: ReturnType<typeof setup>;
  beforeEach(() => {
    ctx = setup();
  });

  it('logs in with valid credentials, stores only a token hash and audits it', async () => {
    const result = await ctx.service.login('Admin@Example.com ', PASSWORD, { ip: '1.2.3.4' });
    if (result.status !== 'AUTHENTICATED') throw new Error('expected a session');
    expect(result.session.activeRole).toBe('ADMIN');
    expect(result.session.token).toHaveLength(43);
    expect(ctx.sessions.sessions[0]!.tokenHash).not.toBe(result.session.token);
    expect(result.session.expiresAt.getTime() - ctx.clock.now().getTime()).toBe(12 * 3_600_000);
    expect(ctx.audit.actions()).toEqual(['auth.login']);
  });

  it('rejects an unknown email with the same generic error', async () => {
    await expect(ctx.service.login('nobody@example.com', PASSWORD, {})).rejects.toBeInstanceOf(InvalidCredentialsError);
    expect(ctx.audit.actions()).toEqual(['auth.login_failed']);
  });

  it('locks the account after repeated failures and unlocks after the lockout period', async () => {
    for (let i = 0; i < 3; i++) {
      await expect(ctx.service.login('admin@example.com', 'wrong', {})).rejects.toBeInstanceOf(InvalidCredentialsError);
    }
    expect(ctx.audit.actions()).toContain('auth.locked');
    await expect(ctx.service.login('admin@example.com', PASSWORD, {})).rejects.toBeInstanceOf(AccountLockedError);
    ctx.clock.advanceMinutes(16);
    await expect(ctx.service.login('admin@example.com', PASSWORD, {})).resolves.toMatchObject({ status: 'AUTHENTICATED' });
  });

  it('F-05 starts a fresh count once a lock has expired, so one more mistake does not re-lock', async () => {
    for (let i = 0; i < 3; i++) {
      await expect(ctx.service.login('admin@example.com', 'wrong', {})).rejects.toBeInstanceOf(InvalidCredentialsError);
    }
    ctx.clock.advanceMinutes(16);
    await expect(ctx.service.login('admin@example.com', 'wrong', {})).rejects.toBeInstanceOf(InvalidCredentialsError);
    expect(ctx.admin.failedLoginCount).toBe(1);
    await expect(ctx.service.login('admin@example.com', PASSWORD, {})).resolves.toMatchObject({ status: 'AUTHENTICATED' });
  });

  it('refuses suspended accounts even with the right password', async () => {
    ctx.admin.status = 'SUSPENDED';
    await expect(ctx.service.login('admin@example.com', PASSWORD, {})).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('authenticates a token and rejects it after logout or expiry', async () => {
    const first = await ctx.service.login('admin@example.com', PASSWORD, {});
    if (first.status !== 'AUTHENTICATED') throw new Error();
    const auth = await ctx.service.authenticate(first.session.token);
    expect(auth.permissions.has('master:write')).toBe(true);
    await ctx.service.logout(auth);
    await expect(ctx.service.authenticate(first.session.token)).rejects.toBeInstanceOf(UnauthenticatedError);

    const second = await ctx.service.login('admin@example.com', PASSWORD, {});
    if (second.status !== 'AUTHENTICATED') throw new Error();
    ctx.clock.advanceMinutes(12 * 60 + 1);
    await expect(ctx.service.authenticate(second.session.token)).rejects.toBeInstanceOf(UnauthenticatedError);
  });

  it('picks the most privileged role as the default active role', () => {
    expect(pickDefaultRole(['PARENT', 'COACH'])).toBe('COACH');
    expect(pickDefaultRole(['SUPER_COACH', 'ADMIN'])).toBe('ADMIN');
    expect(pickDefaultRole([])).toBeNull();
  });
});

describe('AuthService: two-step verification', () => {
  it('asks for a code instead of creating a session, then accepts the right code once', async () => {
    const ctx = setup({ mfaEnabled: true });
    const result = await ctx.service.login('admin@example.com', PASSWORD, {});
    if (result.status !== 'MFA_REQUIRED') throw new Error('expected MFA');
    expect(ctx.sessions.sessions).toHaveLength(0);

    const code = totpCode(SECRET, totpStep(ctx.clock.now()));
    const { session } = await ctx.service.verifyMfaChallenge(result.challengeToken, code, {});
    expect(session.activeRole).toBe('ADMIN');
    expect(ctx.audit.entries.at(-1)).toMatchObject({ action: 'auth.login', after: { method: 'password+totp' } });

    // The challenge is single-use and the same code cannot be replayed on a new challenge.
    await expect(ctx.service.verifyMfaChallenge(result.challengeToken, code, {})).rejects.toBeInstanceOf(UnauthenticatedError);
    const again = await ctx.service.login('admin@example.com', PASSWORD, {});
    if (again.status !== 'MFA_REQUIRED') throw new Error();
    await expect(ctx.service.verifyMfaChallenge(again.challengeToken, code, {})).rejects.toBeInstanceOf(InvalidCodeError);
  });

  it('counts wrong codes towards account lockout', async () => {
    const ctx = setup({ mfaEnabled: true });
    const result = await ctx.service.login('admin@example.com', PASSWORD, {});
    if (result.status !== 'MFA_REQUIRED') throw new Error();
    for (let i = 0; i < 3; i++) {
      await expect(ctx.service.verifyMfaChallenge(result.challengeToken, '000000', {})).rejects.toBeInstanceOf(InvalidCodeError);
    }
    await expect(ctx.service.login('admin@example.com', PASSWORD, {})).rejects.toBeInstanceOf(AccountLockedError);
  });

  it('expires the challenge after 5 minutes', async () => {
    const ctx = setup({ mfaEnabled: true });
    const result = await ctx.service.login('admin@example.com', PASSWORD, {});
    if (result.status !== 'MFA_REQUIRED') throw new Error();
    ctx.clock.advanceMinutes(6);
    const code = totpCode(SECRET, totpStep(ctx.clock.now()));
    await expect(ctx.service.verifyMfaChallenge(result.challengeToken, code, {})).rejects.toBeInstanceOf(UnauthenticatedError);
  });
});

describe('AuthService: access gates', () => {
  it('flags MFA_SETUP_REQUIRED for roles that must use 2FA until it is enabled', async () => {
    const ctx = setup({ mfaRequired: true });
    const login = await ctx.service.login('admin@example.com', PASSWORD, {});
    if (login.status !== 'AUTHENTICATED') throw new Error();
    expect((await ctx.service.authenticate(login.session.token)).gates).toEqual(['MFA_SETUP_REQUIRED']);
    ctx.admin.mfaEnabled = true;
    expect((await ctx.service.authenticate(login.session.token)).gates).toEqual([]);
  });

  it('flags TERMS_PENDING when a newer document needs acceptance', async () => {
    const ctx = setup();
    const login = await ctx.service.login('admin@example.com', PASSWORD, {});
    if (login.status !== 'AUTHENTICATED') throw new Error();
    const v1 = await ctx.legal.publish({ type: 'TERMS', version: '1', contentMd: 'x', requiresAcceptance: true }, ctx.clock.now());
    expect((await ctx.service.authenticate(login.session.token)).gates).toEqual(['TERMS_PENDING']);

    await ctx.legal.accept({ userId: ctx.admin.id, legalDocumentId: v1.id });
    expect((await ctx.service.authenticate(login.session.token)).gates).toEqual([]);

    await ctx.legal.publish({ type: 'TERMS', version: '2', contentMd: 'y', requiresAcceptance: true }, ctx.clock.now());
    expect((await ctx.service.authenticate(login.session.token)).gates).toEqual(['TERMS_PENDING']);

    // Parent-only documents do not block staff.
    await ctx.legal.accept({ userId: ctx.admin.id, legalDocumentId: ctx.legal.docs.at(-1)!.id });
    await ctx.legal.publish({ type: 'PARENT_DOS_DONTS', version: '1', contentMd: 'z', requiresAcceptance: true }, ctx.clock.now());
    expect((await ctx.service.authenticate(login.session.token)).gates).toEqual([]);
  });
});
