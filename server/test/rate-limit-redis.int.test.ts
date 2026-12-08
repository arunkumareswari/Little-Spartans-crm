// CC-02: with REDIS_URL, every API process shares the rate-limit counters.
// Needs a Redis server: set TEST_REDIS_URL (e.g. redis://localhost:6380/15). Skipped without it.
import { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from './helpers.js';

const redisUrl = process.env.TEST_REDIS_URL;

describe.skipIf(!redisUrl)('CC-02 rate limits shared through Redis', () => {
  let a: TestContext;
  let b: TestContext;
  let redis: Redis;
  const login = (ctx: TestContext) =>
    ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'nobody@test.local', password: 'wrong-password-123' }, remoteAddress: '203.0.113.7' });

  beforeAll(async () => {
    redis = new Redis(redisUrl!);
    // Two API processes, same Redis: sign-in allows 3 tries a minute per IP.
    a = await createTestContext({ REDIS_URL: redisUrl!, LOGIN_RATE_LIMIT_PER_MINUTE: '3' });
    b = await createTestContext({ REDIS_URL: redisUrl!, LOGIN_RATE_LIMIT_PER_MINUTE: '3' });
  });
  afterAll(async () => {
    await a.app.close();
    await b.app.close();
    await a.prisma.$disconnect();
    await b.prisma.$disconnect();
    await redis.quit();
  });
  beforeEach(async () => {
    await redis.flushdb();
  });

  it('counts sign-in tries across both processes: the 4th try gets 429 wherever it lands', async () => {
    const codes = [];
    for (const ctx of [a, b, a]) codes.push((await login(ctx)).statusCode);
    expect(codes).not.toContain(429);
    const fourth = await login(b);
    expect(fourth.statusCode).toBe(429);
    expect((await redis.keys('ls-rl:*')).length).toBeGreaterThan(0);
  });

  it('lets requests through when Redis is unreachable (skipOnError)', async () => {
    const down = await createTestContext({ REDIS_URL: 'redis://127.0.0.1:1/0', LOGIN_RATE_LIMIT_PER_MINUTE: '3' });
    try {
      const res = await down.app.inject({ method: 'GET', url: '/api/v1/health' });
      expect(res.statusCode).toBe(200);
    } finally {
      await down.app.close();
      await down.prisma.$disconnect();
    }
  });
});
