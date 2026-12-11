import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestContext, WEB_ORIGIN, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});

const review = (payload: object) => ctx.app.inject({ method: 'POST', url: '/api/v1/attendance/review', headers: { origin: WEB_ORIGIN }, payload });

describe('list items in a request body', () => {
  it('refuses a huge list before checking its items, with a small answer', async () => {
    const res = await review({ attendanceIds: Array(100_000).fill(0), decision: 'APPROVE' });
    expect(res.statusCode).toBe(400);
    expect(res.json().detail).toBe('The request holds too many items.');
    expect(res.body.length).toBeLessThan(1000);
  });

  it('counts lists nested in lists too', async () => {
    const res = await review({ attendanceIds: Array(100).fill(Array(100).fill(0)), decision: 'APPROVE' });
    expect(res.json().detail).toBe('The request holds too many items.');
  });

  it('leaves an ordinary invalid body to the schema', async () => {
    const res = await review({ attendanceIds: [0], decision: 'APPROVE' });
    expect(res.statusCode).toBe(400);
    expect(res.json().errors.length).toBeGreaterThan(0);
  });
});
