// CC-03: per-user limits for signed-in requests, plus a per-IP limit checked before the session lookup.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestContext, loginAs, resetDatabase, type TestContext } from './helpers.js';

const open: TestContext[] = [];
async function context(env: Record<string, string>): Promise<TestContext> {
  const ctx = await createTestContext(env);
  open.push(ctx);
  return ctx;
}
afterEach(async () => {
  for (const ctx of open.splice(0)) {
    await ctx.app.close();
    await ctx.prisma.$disconnect();
  }
});

const me = (ctx: TestContext, cookie: string, remoteAddress = '127.0.0.1') =>
  ctx.app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie }, remoteAddress });

describe('CC-03 per-user limit', () => {
  it('counts each signed-in user on their own, even from the same IP', async () => {
    const ctx = await context({ RATE_LIMIT_PER_USER_PER_MINUTE: '3', RATE_LIMIT_PER_IP_PER_MINUTE: '100' });
    await resetDatabase(ctx.prisma);
    const admin = await loginAs(ctx, 'ADMIN');
    const sc = await loginAs(ctx, 'SUPER_COACH');
    for (let i = 0; i < 3; i += 1) expect((await me(ctx, admin)).statusCode).toBe(200);
    const blocked = await me(ctx, admin);
    expect(blocked.statusCode).toBe(429);
    // Same IP, different user: still allowed.
    expect((await me(ctx, sc)).statusCode).toBe(200);
  });

  it('follows the user across IPs: a new IP does not reset their count', async () => {
    const ctx = await context({ RATE_LIMIT_PER_USER_PER_MINUTE: '2', RATE_LIMIT_PER_IP_PER_MINUTE: '100' });
    await resetDatabase(ctx.prisma);
    const admin = await loginAs(ctx, 'ADMIN');
    expect((await me(ctx, admin, '198.51.100.1')).statusCode).toBe(200);
    expect((await me(ctx, admin, '198.51.100.2')).statusCode).toBe(200);
    expect((await me(ctx, admin, '198.51.100.3')).statusCode).toBe(429);
  });

  it('counts anonymous requests per IP', async () => {
    const ctx = await context({ RATE_LIMIT_PER_USER_PER_MINUTE: '2', RATE_LIMIT_PER_IP_PER_MINUTE: '100' });
    const health = (ip: string) => ctx.app.inject({ method: 'GET', url: '/api/v1/health', remoteAddress: ip });
    expect((await health('198.51.100.7')).statusCode).toBe(200);
    expect((await health('198.51.100.7')).statusCode).toBe(200);
    expect((await health('198.51.100.7')).statusCode).toBe(429);
    expect((await health('198.51.100.8')).statusCode).toBe(200);
  });
});

describe('CC-03 per-IP limit before the session lookup', () => {
  it('stops a cookie flood from one IP before it reaches the session table', async () => {
    const ctx = await context({ RATE_LIMIT_PER_USER_PER_MINUTE: '1000', RATE_LIMIT_PER_IP_PER_MINUTE: '5' });
    const lookup = vi.spyOn(ctx.container.authService, 'authenticate');
    const codes = [];
    for (let i = 0; i < 8; i += 1) codes.push((await me(ctx, `ls_session=not-a-real-token-${i}`, '203.0.113.9')).statusCode);
    expect(codes.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(codes.slice(5)).toEqual([429, 429, 429]);
    expect(lookup).toHaveBeenCalledTimes(5);
  });
});
