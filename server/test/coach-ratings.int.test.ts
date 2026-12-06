import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { FakeClock } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

const clock = new FakeClock(new Date('2026-12-01T04:30:00Z')); // Tue 1 Dec 2026, in 2026-Q4
let ctx: TestContext;
let coachId: string;

beforeAll(async () => {
  ctx = await createTestContext({}, { clock });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});

const as = async (role: RoleName) => ({ cookie: await loginAs(ctx, role), origin: WEB_ORIGIN });
type Method = 'GET' | 'POST';
const api = (method: Method, url: string, headers: Record<string, string>, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers, ...(payload ? { payload } : {}) });
const rate = async (body: object = {}) => api('POST', '/coach-ratings', await as('SUPER_COACH'), { coachId, period: '2026-Q4', overall: 4.5, note: 'Great with the little ones', ...body });

beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  await as('COACH');
  const user = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'coach@test.local' } });
  coachId = (await ctx.prisma.coach.create({ data: { userId: user.id, code: 'COACH-0001', joinedOn: new Date('2026-01-01') } })).id;
});

describe('coach rating (COACH-03)', () => {
  it('CR-01 only the Super Coach enters a rating', async () => {
    for (const role of ['ADMIN', 'COACH', 'PARENT'] as const) {
      expect((await api('POST', '/coach-ratings', await as(role), { coachId, period: '2026-Q4', overall: 4 })).statusCode).toBe(403);
    }
    expect((await api('POST', '/coach-ratings', { origin: WEB_ORIGIN }, { coachId, period: '2026-Q4', overall: 4 })).statusCode).toBe(401);
    expect((await rate()).statusCode).toBe(201);
  });

  it('CR-02 the score is 1 to 5 in half steps', async () => {
    for (const overall of [0.5, 5.5, 4.2, 0]) expect((await rate({ overall })).statusCode, String(overall)).toBe(overall === 4.2 ? 422 : 400);
    for (const overall of [1, 3.5, 5]) expect((await rate({ overall })).statusCode, String(overall)).toBeLessThan(300);
  });

  it('CR-03 a second entry for the same quarter changes the rating and is audited', async () => {
    const first = await rate({ overall: 4 });
    expect(first.json().created).toBe(true);
    const second = await rate({ overall: 5, note: 'Promoted to lead' });
    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual({ id: first.json().id, created: false });
    expect(await ctx.prisma.coachRating.count()).toBe(1);
    const audit = await ctx.prisma.auditLog.findFirst({ where: { action: 'coach_rating.update', entityId: first.json().id } });
    expect(audit?.before).toMatchObject({ overall: 4 });
    expect(audit?.after).toMatchObject({ overall: 5 });
  });

  it('CR-04 a quarter that has not started cannot be rated', async () => {
    const res = await rate({ period: '2027-Q1' });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('PERIOD_NOT_STARTED');
    expect((await rate({ period: '2026-Q3' })).statusCode).toBe(201);
    expect((await rate({ period: '2026-5' })).statusCode).toBe(400);
  });

  it('an unknown coach is a 404', async () => {
    expect((await rate({ coachId: '018f0000-0000-7000-8000-000000000000' })).statusCode).toBe(404);
  });

  it('CR-05 the Admin and Super Coach list everyone; a coach sees only their own; a parent nothing', async () => {
    await rate({ overall: 4.5 });
    const other = await ctx.prisma.user.create({ data: { email: 'other@test.local', fullName: 'Other Coach', passwordHash: 'x', status: 'ACTIVE' } });
    const otherCoach = await ctx.prisma.coach.create({ data: { userId: other.id, code: 'COACH-0002', joinedOn: new Date('2026-01-01') } });
    await rate({ coachId: otherCoach.id, overall: 3 });

    expect((await api('GET', '/coach-ratings', await as('ADMIN'))).json().items).toHaveLength(2);
    expect((await api('GET', '/coach-ratings?period=2026-Q4', await as('SUPER_COACH'))).json().items).toHaveLength(2);
    const mine = (await api('GET', `/coach-ratings?coachId=${otherCoach.id}`, await as('COACH'))).json().items;
    expect(mine).toEqual([expect.objectContaining({ overall: 4.5, period: '2026-Q4', coach: expect.objectContaining({ code: 'COACH-0001' }) })]); // the filter cannot widen it
    expect((await api('GET', '/coach-ratings', await as('PARENT'))).statusCode).toBe(403);
  });

  it('a rating that is not yet visible stays hidden from the coach', async () => {
    const id = (await rate()).json().id;
    await ctx.prisma.coachRating.update({ where: { id }, data: { visibleToCoachAt: null } });
    expect((await api('GET', '/coach-ratings', await as('COACH'))).json().items).toEqual([]);
    expect((await api('GET', '/coach-ratings', await as('ADMIN'))).json().items).toHaveLength(1);
  });
});
