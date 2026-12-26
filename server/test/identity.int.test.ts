import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { totpCode, totpStep } from '../src/lib/totp.js';
import { createTestContext, createUser, loginAs, resetDatabase, TEST_PASSWORD, WEB_ORIGIN, type TestContext } from './helpers.js';

let ctx: TestContext;
let mfaCtx: TestContext; // same app with 2FA mandatory for admins, as in production

beforeAll(async () => {
  ctx = await createTestContext();
  mfaCtx = await createTestContext({ MFA_REQUIRED_ROLES: 'ADMIN,SUPER_COACH' });
});
afterAll(async () => {
  for (const c of [ctx, mfaCtx]) {
    await c.app.close();
    await c.prisma.$disconnect();
  }
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  ctx.notifier.sent.length = 0;
  mfaCtx.notifier.sent.length = 0;
});

const json = { origin: WEB_ORIGIN };
const tokenFrom = (url: string) => url.split('#token=')[1]!;
const cookieFrom = (res: { cookies: { name: string; value: string }[] }, name: string) => res.cookies.find((c) => c.name === name)?.value;

describe('staff invite → accept → sign in', () => {
  it('admin invites a coach who sets a password and signs in', async () => {
    const admin = await loginAs(ctx, 'ADMIN');
    const invite = await ctx.app.inject({
      method: 'POST', url: '/api/v1/users', headers: { cookie: admin, ...json },
      payload: { email: 'karthik@test.local', fullName: 'Coach Karthik', phone: '98765 00001', roles: ['COACH'] },
    });
    expect(invite.statusCode).toBe(201);
    expect(invite.json().user).toMatchObject({ status: 'INVITED', phoneE164: '+919876500001', roles: ['COACH'] });
    const token = tokenFrom(invite.json().inviteUrl);

    const inspect = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/invite/inspect', headers: json, payload: { token } });
    expect(inspect.json()).toEqual({ fullName: 'Coach Karthik', email: 'karthik@test.local' });

    const weak = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/invite/accept', headers: json, payload: { token, password: 'short' } });
    expect(weak.statusCode).toBe(400);
    expect(weak.json().errors).toEqual([{ path: 'password', message: 'Use at least 8 characters' }]);

    const accept = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/invite/accept', headers: json, payload: { token, password: 'football-every-saturday' } });
    expect(accept.statusCode).toBe(204);

    const login = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'karthik@test.local', password: 'football-every-saturday' } });
    expect(login.json()).toMatchObject({ status: 'AUTHENTICATED', user: { activeRole: 'COACH' } });
  });

  it('only admins can manage users', async () => {
    const coach = await loginAs(ctx, 'COACH');
    const res = await ctx.app.inject({ method: 'GET', url: '/api/v1/users', headers: { cookie: coach } });
    expect(res.statusCode).toBe(403);
  });

  it('suspending a user requires a reason and ends their sessions immediately', async () => {
    const admin = await loginAs(ctx, 'ADMIN');
    const coachCookie = await loginAs(ctx, 'COACH');
    const coach = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'coach@test.local' } });

    const noReason = await ctx.app.inject({ method: 'PATCH', url: `/api/v1/users/${coach.id}`, headers: { cookie: admin, ...json }, payload: { status: 'SUSPENDED' } });
    expect(noReason.statusCode).toBe(400);

    const res = await ctx.app.inject({
      method: 'PATCH', url: `/api/v1/users/${coach.id}`, headers: { cookie: admin, ...json },
      payload: { status: 'SUSPENDED', confirm: true, reason: 'Contract ended' },
    });
    expect(res.statusCode).toBe(200);
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: coachCookie } })).statusCode).toBe(401);
  });
});

describe('parent OTP sign-in', () => {
  it('request → code on WhatsApp → verify → 30-day session', async () => {
    await createUser(ctx.prisma, 'PARENT', 'parent@test.local', { phoneE164: '+919876543210' });
    const req = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', headers: json, payload: { phone: '98765 43210' } });
    expect(req.statusCode).toBe(202);
    const code = ctx.notifier.last('OTP_LOGIN')!.params.code!;

    const unknown = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', headers: json, payload: { phone: '9123456789' } });
    expect(unknown.statusCode).toBe(202); // same answer for unknown numbers
    expect(unknown.json()).toEqual(req.json());

    const bad = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', headers: json, payload: { phone: '9876543210', code: '000000' } });
    expect(bad.statusCode).toBe(401);
    expect(bad.json().code).toBe('INVALID_CODE');

    const ok = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', headers: json, payload: { phone: '9876543210', code } });
    expect(ok.json()).toMatchObject({ status: 'AUTHENTICATED', user: { activeRole: 'PARENT' } });
    const cookie = ok.cookies.find((c) => c.name === 'ls_session')!;
    const days = ((cookie.expires as Date).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29);
  });
});

describe('password reset', () => {
  it('forgot → link → reset signs out old sessions; unknown emails get the same answer', async () => {
    const oldCookie = await loginAs(ctx, 'COACH');
    const res = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/password/forgot', headers: json, payload: { email: 'coach@test.local' } });
    expect(res.statusCode).toBe(202);
    const unknown = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/password/forgot', headers: json, payload: { email: 'nobody@test.local' } });
    expect(unknown.json()).toEqual(res.json());

    const token = tokenFrom(ctx.notifier.last('PASSWORD_RESET')!.params.link!);
    const reset = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/password/reset', headers: json, payload: { token, password: 'brand-new-long-password' } });
    expect(reset.statusCode).toBe(204);
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: oldCookie } })).statusCode).toBe(401);

    const login = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'coach@test.local', password: 'brand-new-long-password' } });
    expect(login.statusCode).toBe(200);
  });
});

describe('login link for staff', () => {
  it('gives the Admin a reset link for an active person, which works; a coach may not ask for one', async () => {
    const coach = await loginAs(ctx, 'COACH');
    const admin = await loginAs(ctx, 'ADMIN');
    const { id } = await ctx.prisma.user.findFirstOrThrow({ where: { email: 'coach@test.local' } });
    const ask = (cookie: string) => ctx.app.inject({ method: 'POST', url: `/api/v1/users/${id}/login-link`, headers: { cookie, origin: WEB_ORIGIN } });
    expect((await ask(coach)).statusCode).toBe(403);
    const res = await ask(admin);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().kind).toBe('RESET');
    const token = res.json().url.split('#token=')[1];
    const reset = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/password/reset', headers: json, payload: { token, password: 'football-every-saturday' } });
    expect(reset.statusCode, reset.body).toBeLessThan(300);
    expect(await ctx.prisma.auditLog.count({ where: { action: 'user.reset_link' } })).toBe(1);
  });
});

describe('change password', () => {
  it('needs the current password and a strong new one, then signs out everywhere', async () => {
    const cookie = await loginAs(ctx, 'COACH');
    const change = (payload: object) => ctx.app.inject({ method: 'POST', url: '/api/v1/auth/password/change', headers: { cookie, ...json }, payload });
    const wrong = await change({ currentPassword: 'not-my-password', newPassword: 'football-every-saturday' });
    expect(wrong.statusCode).toBe(400);
    expect(wrong.body).toContain('current password is not right');
    expect((await change({ currentPassword: TEST_PASSWORD, newPassword: 'short' })).statusCode).toBe(400);
    expect((await change({ currentPassword: TEST_PASSWORD, newPassword: 'football-every-saturday' })).statusCode).toBe(204);
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } })).statusCode).toBe(401);
    const login = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'coach@test.local', password: 'football-every-saturday' } });
    expect(login.statusCode).toBe(200);
    expect(await ctx.prisma.auditLog.count({ where: { action: 'auth.password_changed' } })).toBe(1);
  });

  it('is not open to someone who is not signed in', async () => {
    const res = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/password/change', headers: json, payload: { currentPassword: 'a', newPassword: 'football-every-saturday' } });
    expect(res.statusCode).toBe(401);
  });
});

describe('mandatory 2FA for admins', () => {
  it('gates the admin until an authenticator is set up, then requires a code at every sign-in', async () => {
    await createUser(mfaCtx.prisma, 'ADMIN', 'admin@test.local');
    const first = await mfaCtx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'admin@test.local', password: TEST_PASSWORD } });
    expect(first.json()).toMatchObject({ status: 'AUTHENTICATED', user: { gates: ['MFA_SETUP_REQUIRED'] } });
    const cookie = `ls_session=${cookieFrom(first, 'ls_session')}`;

    const blocked = await mfaCtx.app.inject({ method: 'GET', url: '/api/v1/centers', headers: { cookie } });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json().code).toBe('MFA_SETUP_REQUIRED');

    const setup = await mfaCtx.app.inject({ method: 'POST', url: '/api/v1/auth/mfa/setup', headers: { cookie, ...json } });
    const { secret, otpauthUri } = setup.json();
    expect(otpauthUri).toContain('otpauth://totp/');
    const stored = await mfaCtx.prisma.user.findUniqueOrThrow({ where: { email: 'admin@test.local' } });
    expect(Buffer.from(stored.totpSecretEnc!).toString('utf8')).not.toContain(secret); // encrypted at rest

    const wrong = await mfaCtx.app.inject({ method: 'POST', url: '/api/v1/auth/mfa/enable', headers: { cookie, ...json }, payload: { code: '000000' } });
    expect(wrong.statusCode).toBe(401);
    const enable = await mfaCtx.app.inject({
      method: 'POST', url: '/api/v1/auth/mfa/enable', headers: { cookie, ...json }, payload: { code: totpCode(secret, totpStep(new Date())) },
    });
    expect(enable.statusCode).toBe(204);
    expect((await mfaCtx.app.inject({ method: 'GET', url: '/api/v1/centers', headers: { cookie } })).statusCode).toBe(200);

    // Next sign-in: password alone is not enough.
    await mfaCtx.prisma.user.update({ where: { id: stored.id }, data: { mfaLastStep: null } }); // allow the current code again for the test
    const second = await mfaCtx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'admin@test.local', password: TEST_PASSWORD } });
    expect(second.json()).toEqual({ status: 'MFA_REQUIRED' });
    expect(cookieFrom(second, 'ls_session')).toBeUndefined();
    const challenge = second.cookies.find((c) => c.name === 'ls_mfa')!;
    expect(challenge).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/api/v1/auth/mfa' });

    const verify = await mfaCtx.app.inject({
      method: 'POST', url: '/api/v1/auth/mfa/verify', headers: { cookie: `ls_mfa=${challenge.value}`, ...json },
      payload: { code: totpCode(secret, totpStep(new Date())) },
    });
    expect(verify.json()).toMatchObject({ status: 'AUTHENTICATED', user: { mfaEnabled: true, gates: [] } });
  });
});

describe('forced terms & conditions (BR-10)', () => {
  it('blocks the app until the latest version is read and accepted; a new version re-triggers it', async () => {
    const admin = await loginAs(ctx, 'ADMIN');
    const coach = await loginAs(ctx, 'COACH');
    const terms = 'These are the academy terms and conditions. '.repeat(5);

    const tooShort = await ctx.app.inject({ method: 'POST', url: '/api/v1/legal-documents', headers: { cookie: admin, ...json }, payload: { type: 'TERMS', version: '1', contentMd: 'Short' } });
    expect(tooShort.statusCode).toBe(400);
    const coachPublish = await ctx.app.inject({ method: 'POST', url: '/api/v1/legal-documents', headers: { cookie: coach, ...json }, payload: { type: 'TERMS', version: '1', contentMd: terms } });
    expect(coachPublish.statusCode).toBe(403);

    const published = await ctx.app.inject({ method: 'POST', url: '/api/v1/legal-documents', headers: { cookie: admin, ...json }, payload: { type: 'TERMS', version: '2026.1', contentMd: terms } });
    expect(published.statusCode).toBe(201);
    const docId = published.json().id;

    const blocked = await ctx.app.inject({ method: 'GET', url: '/api/v1/centers', headers: { cookie: coach } });
    expect(blocked.json().code).toBe('TERMS_PENDING');
    const me = await ctx.app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: coach } });
    expect(me.json().gates).toEqual(['TERMS_PENDING']);

    const pending = await ctx.app.inject({ method: 'GET', url: '/api/v1/legal-documents/pending', headers: { cookie: coach } });
    expect(pending.json().items.map((d: { id: string }) => d.id)).toEqual([docId]);

    const notScrolled = await ctx.app.inject({ method: 'POST', url: `/api/v1/legal-documents/${docId}/accept`, headers: { cookie: coach, ...json }, payload: { scrolledToEnd: false } });
    expect(notScrolled.statusCode).toBe(400);
    const accept = await ctx.app.inject({ method: 'POST', url: `/api/v1/legal-documents/${docId}/accept`, headers: { cookie: coach, ...json }, payload: { scrolledToEnd: true } });
    expect(accept.statusCode).toBe(204);
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/centers', headers: { cookie: coach } })).statusCode).toBe(200);

    const acceptance = await ctx.prisma.documentAcceptance.findFirstOrThrow({ where: { legalDocumentId: docId } });
    expect(acceptance.scrolledToEnd).toBe(true);

    const dupVersion = await ctx.app.inject({ method: 'POST', url: '/api/v1/legal-documents', headers: { cookie: admin, ...json }, payload: { type: 'TERMS', version: '2026.1', contentMd: terms } });
    expect(dupVersion.statusCode).toBe(409);
  });
});

describe('PATCH /users/:id changes a staff member\'s name, email and mobile', () => {
  const patch = (id: string, cookie: string, payload: object) =>
    ctx.app.inject({ method: 'PATCH', url: `/api/v1/users/${id}`, headers: { cookie, ...json }, payload: { confirm: true, reason: 'Typo in the details', ...payload } });

  it('saves them, signs the person out on a new email, and audits it', async () => {
    const admin = await loginAs(ctx, 'ADMIN');
    const old = await loginAs(ctx, 'COACH');
    const coach = await ctx.prisma.user.findFirstOrThrow({ where: { roles: { some: { role: 'COACH' } } } });
    const res = await patch(coach.id, admin, { fullName: 'Ravi K', email: 'Ravi.New@Example.com', phone: '98400 22222' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ fullName: 'Ravi K', email: 'ravi.new@example.com', phoneE164: '+919840022222' });
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: old } })).statusCode).toBe(401);
    expect(await ctx.prisma.auditLog.count({ where: { action: 'user.update', entityId: coach.id } })).toBe(1);
    expect((await patch(coach.id, admin, { phone: null })).json().phoneE164).toBeNull();
  });

  it('refuses an email already in use, a bad number and a coach as the editor', async () => {
    const admin = await loginAs(ctx, 'ADMIN');
    const coachCookie = await loginAs(ctx, 'COACH');
    const coach = await ctx.prisma.user.findFirstOrThrow({ where: { roles: { some: { role: 'COACH' } } } });
    const other = await ctx.prisma.user.findFirstOrThrow({ where: { roles: { some: { role: 'ADMIN' } } } });
    expect((await patch(coach.id, admin, { email: other.email })).statusCode).toBe(409);
    expect((await patch(coach.id, admin, { phone: '12345' })).statusCode).toBe(400);
    expect((await patch(coach.id, coachCookie, { fullName: 'Someone Else' })).statusCode).toBe(403);
  });
});
