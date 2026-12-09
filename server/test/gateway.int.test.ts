// GW-01: which proxy headers the API believes, and API responses never cached.
import { afterEach, describe, expect, it } from 'vitest';
import { createTestContext, loginAs, resetDatabase, type TestContext } from './helpers.js';

const open: TestContext[] = [];
async function context(env: Record<string, string> = {}): Promise<TestContext> {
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

const health = (ctx: TestContext, remoteAddress: string, forwardedFor: string) =>
  ctx.app.inject({ method: 'GET', url: '/api/v1/health', remoteAddress, headers: { 'x-forwarded-for': forwardedFor } });

describe('GW-01 X-Forwarded-For trust', () => {
  it('ignores a forged header from a public address, so it cannot dodge the per-IP limit', async () => {
    const ctx = await context({ RATE_LIMIT_PER_USER_PER_MINUTE: '2', RATE_LIMIT_PER_IP_PER_MINUTE: '100' });
    expect((await health(ctx, '203.0.113.20', '198.51.100.1')).statusCode).toBe(200);
    expect((await health(ctx, '203.0.113.20', '198.51.100.2')).statusCode).toBe(200);
    expect((await health(ctx, '203.0.113.20', '198.51.100.3')).statusCode).toBe(429);
  });

  it('believes the header from Caddy on the private Docker network, so each client is counted on its own', async () => {
    const ctx = await context({ RATE_LIMIT_PER_USER_PER_MINUTE: '2', RATE_LIMIT_PER_IP_PER_MINUTE: '100' });
    const caddy = '172.18.0.5';
    expect((await health(ctx, caddy, '198.51.100.1')).statusCode).toBe(200);
    expect((await health(ctx, caddy, '198.51.100.1')).statusCode).toBe(200);
    expect((await health(ctx, caddy, '198.51.100.1')).statusCode).toBe(429);
    expect((await health(ctx, caddy, '198.51.100.2')).statusCode).toBe(200);
  });
});

describe('GW-01 caching', () => {
  it('marks API answers no-store, error answers included', async () => {
    const ctx = await context();
    await resetDatabase(ctx.prisma);
    const admin = await loginAs(ctx, 'ADMIN');
    const me = await ctx.app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: admin } });
    expect(me.statusCode).toBe(200);
    expect(me.headers['cache-control']).toBe('no-store');
    const anonymous = await ctx.app.inject({ method: 'GET', url: '/api/v1/auth/me' });
    expect(anonymous.statusCode).toBe(401);
    expect(anonymous.headers['cache-control']).toBe('no-store');
  });
});

describe('F-07 HTTP timeouts', () => {
  it('gives a client 30 s to send a request and closes a socket idle for 60 s', async () => {
    const ctx = await context();
    expect(ctx.app.initialConfig.connectionTimeout).toBe(60_000);
    expect(ctx.app.server.requestTimeout).toBe(30_000);
    expect(ctx.app.server.timeout).toBe(60_000);
  });
});

describe('F-12 request id', () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const withId = (ctx: TestContext, id?: string) =>
    ctx.app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: id === undefined ? {} : { 'x-request-id': id } });

  it('keeps a client x-request-id that is a valid UUID', async () => {
    const ctx = await context();
    const id = '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
    const res = await withId(ctx, id);
    expect(res.headers['x-request-id']).toBe(id);
    expect(res.json().requestId).toBe(id);
  });

  it.each([
    ['free text', 'hello-from-attacker'],
    ['log injection', 'abc\nlevel=fatal msg=forged'],
    ['UUID with extra text', '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b; drop'],
    ['empty', ''],
  ])('replaces a %s id with a fresh UUID', async (_name, id) => {
    const ctx = await context();
    const res = await withId(ctx, id);
    const given = res.headers['x-request-id'] as string;
    expect(given).toMatch(UUID);
    expect(given).not.toBe(id);
    expect(res.json().requestId).toBe(given);
  });

  it('generates a UUID when no id is sent', async () => {
    const ctx = await context();
    expect((await withId(ctx)).headers['x-request-id']).toMatch(UUID);
  });
});
