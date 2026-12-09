import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, createUser, loginAs, resetDatabase, TEST_PASSWORD, WEB_ORIGIN, type TestContext } from './helpers.js';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
});

describe('POST /api/v1/auth/login', () => {
  it('sets an httpOnly SameSite=Lax session cookie and returns the user', async () => {
    await createUser(ctx.prisma, 'ADMIN', 'admin@test.local');
    const res = await ctx.app.inject({
      method: 'POST', url: '/api/v1/auth/login', payload: { email: 'admin@test.local', password: TEST_PASSWORD },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'AUTHENTICATED', user: { email: 'admin@test.local', activeRole: 'ADMIN', gates: [] } });
    expect(res.json().user.permissions).toContain('master:write');
    const cookie = res.cookies.find((c) => c.name === 'ls_session')!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe('Lax');
    expect(res.body).not.toContain(cookie.value); // token never in the JSON body
  });

  it('returns a generic problem+json 401 for a wrong password', async () => {
    await createUser(ctx.prisma, 'ADMIN', 'admin@test.local');
    const res = await ctx.app.inject({
      method: 'POST', url: '/api/v1/auth/login', payload: { email: 'admin@test.local', password: 'nope' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.json()).toMatchObject({ code: 'INVALID_CREDENTIALS', status: 401 });
  });

  it('locks the account (423) after 5 failed attempts', async () => {
    await createUser(ctx.prisma, 'ADMIN', 'admin@test.local');
    for (let i = 0; i < 5; i++) {
      await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'admin@test.local', password: 'bad' } });
    }
    const res = await ctx.app.inject({
      method: 'POST', url: '/api/v1/auth/login', payload: { email: 'admin@test.local', password: TEST_PASSWORD },
    });
    expect(res.statusCode).toBe(423);
    expect(res.headers['retry-after']).toBeDefined();
  });

  it('F-05 counts parallel wrong passwords atomically, so they lock the account', async () => {
    await createUser(ctx.prisma, 'ADMIN', 'admin@test.local');
    const attempts = await Promise.all(
      Array.from({ length: 10 }, () => ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'admin@test.local', password: 'bad' } })),
    );
    const codes = attempts.map((r) => r.statusCode);
    expect(codes.every((c) => c === 401 || c === 423)).toBe(true);
    const user = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'admin@test.local' } });
    // Every attempt that reached the password check is counted (a lost update would leave 1).
    // Attempts that arrive once the account is already locked get 423 and are not counted.
    expect(user.failedLoginCount).toBe(codes.filter((c) => c === 401).length);
    expect(user.failedLoginCount).toBeGreaterThanOrEqual(5);
    expect(user.lockedUntil?.getTime()).toBeGreaterThan(Date.now());
    const right = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'admin@test.local', password: TEST_PASSWORD } });
    expect(right.statusCode).toBe(423);
  });

  it('validates the body (400 with field errors)', async () => {
    const res = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'not-an-email' } });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('VALIDATION_ERROR');
  });
});

describe('session lifecycle', () => {
  it('GET /auth/me works with the cookie and fails after logout', async () => {
    const cookie = await loginAs(ctx, 'COACH');

    const me = await ctx.app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ activeRole: 'COACH' });
    expect(me.json().permissions).not.toContain('master:write');

    const out = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: { cookie, origin: WEB_ORIGIN } });
    expect(out.statusCode).toBe(204);

    const after = await ctx.app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } });
    expect(after.statusCode).toBe(401);

    const actions = (await ctx.prisma.auditLog.findMany({ orderBy: { createdAt: 'asc' } })).map((a) => a.action);
    expect(actions).toEqual(['auth.login', 'auth.logout']);
  });

  it('rejects anonymous access to protected routes', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/v1/auth/me' });
    expect(res.statusCode).toBe(401);
    expect(res.json().code).toBe('UNAUTHENTICATED');
  });
});

describe('platform', () => {
  it('GET /api/v1/health reports the database is up', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', database: 'up' });
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('unknown routes return problem+json 404', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/v1/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('ROUTE_NOT_FOUND');
  });

  it('blocks state-changing requests from a foreign origin (CSRF defence)', async () => {
    const cookie = await loginAs(ctx, 'ADMIN');
    const res = await ctx.app.inject({
      method: 'POST', url: '/api/v1/centers', headers: { cookie, origin: 'https://evil.example' },
      payload: { name: 'Evil', address: 'Somewhere far away' },
    });
    expect(res.statusCode).toBe(403);
  });

  it('audit_logs is append-only at the database level', async () => {
    await loginAs(ctx, 'ADMIN');
    await expect(ctx.prisma.auditLog.updateMany({ data: { action: 'tampered' } })).rejects.toThrow(/append-only/);
    await expect(ctx.prisma.auditLog.deleteMany({})).rejects.toThrow(/append-only/);
  });
});

describe('login rate limit', () => {
  it('returns 429 once an IP exceeds the per-minute login limit', async () => {
    const limited = await createTestContext({ LOGIN_RATE_LIMIT_PER_MINUTE: '3' });
    try {
      const attempt = () =>
        limited.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'x@test.local', password: 'bad' } });
      for (let i = 0; i < 3; i++) expect((await attempt()).statusCode).toBe(401);
      const blocked = await attempt();
      expect(blocked.statusCode).toBe(429);
      expect(blocked.json().code).toBe('RATE_LIMITED');
    } finally {
      await limited.app.close();
      await limited.prisma.$disconnect();
    }
  });
});
