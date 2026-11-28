import { beforeEach, describe, expect, it } from 'vitest';
import {
  FakeClock,
  InMemoryAudit,
  InMemorySessions,
  InMemoryUsers,
  makeUser,
  PlainTextHasher,
  StaticPermissions,
} from '../../../test/fakes.js';
import { AccountLockedError, ForbiddenError, InvalidCredentialsError, UnauthenticatedError } from '../../core/errors.js';
import { AuthService, pickDefaultRole } from './auth.service.js';

const PASSWORD = 'correct horse battery';

describe('AuthService', () => {
  let users: InMemoryUsers;
  let sessions: InMemorySessions;
  let audit: InMemoryAudit;
  let clock: FakeClock;
  let service: AuthService;

  beforeEach(() => {
    users = new InMemoryUsers([makeUser()]);
    sessions = new InMemorySessions(users);
    audit = new InMemoryAudit();
    clock = new FakeClock();
    service = new AuthService({
      users, sessions, audit, clock,
      permissions: new StaticPermissions({ ADMIN: ['master:write'], COACH: ['attendance:mark'] }),
      hasher: new PlainTextHasher(),
      options: { sessionTtlHours: 12, maxFailedAttempts: 3, lockoutMinutes: 15 },
    });
  });

  it('logs in with valid credentials, creates a session and audits it', async () => {
    const result = await service.login('Admin@Example.com ', PASSWORD, { ip: '1.2.3.4' });

    expect(result.user.activeRole).toBe('ADMIN');
    expect(result.user.permissions).toEqual(['master:write']);
    expect(result.token).toHaveLength(43);
    expect(sessions.sessions[0]!.tokenHash).not.toBe(result.token); // only the hash is stored
    expect(result.expiresAt.getTime() - clock.now().getTime()).toBe(12 * 3_600_000);
    expect(audit.actions()).toEqual(['auth.login']);
  });

  it('rejects an unknown email with the same generic error', async () => {
    await expect(service.login('nobody@example.com', PASSWORD, {})).rejects.toBeInstanceOf(InvalidCredentialsError);
    expect(audit.actions()).toEqual(['auth.login_failed']);
  });

  it('counts failed attempts and locks the account after the limit', async () => {
    for (let i = 0; i < 2; i++) {
      await expect(service.login('admin@example.com', 'wrong', {})).rejects.toBeInstanceOf(InvalidCredentialsError);
    }
    expect(users.users[0]!.failedLoginCount).toBe(2);

    await expect(service.login('admin@example.com', 'wrong', {})).rejects.toBeInstanceOf(InvalidCredentialsError);
    expect(users.users[0]!.lockedUntil).toEqual(new Date(clock.now().getTime() + 15 * 60_000));
    expect(audit.actions()).toContain('auth.locked');

    // Even the right password is refused while locked…
    await expect(service.login('admin@example.com', PASSWORD, {})).rejects.toBeInstanceOf(AccountLockedError);
    // …and accepted once the lock expires.
    clock.advanceMinutes(16);
    await expect(service.login('admin@example.com', PASSWORD, {})).resolves.toMatchObject({ user: { id: 'user-1' } });
    expect(users.users[0]!.failedLoginCount).toBe(0);
  });

  it('refuses suspended or invited accounts even with the right password', async () => {
    users.users[0]!.status = 'SUSPENDED';
    await expect(service.login('admin@example.com', PASSWORD, {})).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('authenticates a valid token and rejects it after logout or expiry', async () => {
    const { token } = await service.login('admin@example.com', PASSWORD, {});
    const auth = await service.authenticate(token);
    expect(auth.role).toBe('ADMIN');
    expect(auth.permissions.has('master:write')).toBe(true);

    await service.logout(auth);
    await expect(service.authenticate(token)).rejects.toBeInstanceOf(UnauthenticatedError);

    const second = await service.login('admin@example.com', PASSWORD, {});
    clock.advanceMinutes(12 * 60 + 1);
    await expect(service.authenticate(second.token)).rejects.toBeInstanceOf(UnauthenticatedError);
  });

  it('picks the most privileged role as the default active role', () => {
    expect(pickDefaultRole(['PARENT', 'COACH'])).toBe('COACH');
    expect(pickDefaultRole(['SUPER_COACH', 'ADMIN'])).toBe('ADMIN');
    expect(pickDefaultRole([])).toBeNull();
  });
});
