import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { FakeClock } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

// "Now" is Tue 1 Dec 2026, 10:00 IST.
const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
let ctx: TestContext;
let batchId: string;
const cookies = new Map<RoleName, string>();

beforeAll(async () => {
  ctx = await createTestContext({}, { clock });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});

async function call(method: 'GET' | 'POST' | 'PUT', url: string, role: RoleName | null, payload?: unknown) {
  let cookie: string | undefined;
  if (role) {
    if (!cookies.has(role)) cookies.set(role, await loginAs(ctx, role));
    cookie = cookies.get(role);
  }
  return ctx.app.inject({ method, url: `/api/v1${url}`, payload: payload as object | undefined, headers: { ...(cookie ? { cookie } : {}), origin: WEB_ORIGIN } });
}
const admin = (method: Parameters<typeof call>[0], url: string, payload?: unknown) => call(method, url, 'ADMIN', payload);

beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  cookies.clear();
  const centre = await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: 'Chennai' } });
  const program = await ctx.prisma.program.create({ data: { name: 'Movers', family: 'MULTI_SPORTS', minAgeMonths: 30, maxAgeMonths: 42 } });
  const res = await admin('POST', '/batches', { programId: program.id, centerId: centre.id, name: 'Movers Tue', daysOfWeek: [2], startTime: '16:00', endTime: '17:00', capacity: 10, validFrom: '2026-12-01' });
  batchId = res.json().batch.id;
  expect((await admin('POST', '/holidays', { scope: 'GLOBAL', dateFrom: '2026-12-04', dateTo: '2026-12-04', reason: 'PUBLIC' })).statusCode).toBe(201);
});

const extra = (over: object = {}) => ({ batchId, dates: ['2026-12-03'], startTime: '10:00', endTime: '11:00', title: 'Extra drill', venue: 'Court 1', ...over });
const sessionsOn = async (date: string) => (await admin('GET', `/sessions?from=${date}&to=${date}`)).json().items as { id: string; origin: string; status: string }[];

describe('class plan', () => {
  it('only the admin and the super coach write; coaches, parents and strangers cannot', async () => {
    for (const role of ['COACH', 'PARENT'] as const) {
      expect((await call('POST', '/class-plan/sessions', role, extra())).statusCode).toBe(403);
      expect((await call('PUT', '/class-plan/day-notes/2026-12-03', role, { note: 'x' })).statusCode).toBe(403);
      expect((await call('POST', '/class-plan/copy-day', role, { from: '2026-12-08', to: '2026-12-09' })).statusCode).toBe(403);
    }
    expect((await call('POST', '/class-plan/sessions', 'SUPER_COACH', extra({ dates: ['2026-12-03'] }))).statusCode).toBe(201);
    expect((await call('POST', '/class-plan/sessions', null, extra())).statusCode).toBe(401);
    expect((await call('GET', '/class-plan?from=2026-12-01&to=2026-12-31', 'SUPER_COACH')).statusCode).toBe(200);
    expect((await call('GET', '/class-plan?from=2026-12-01&to=2026-12-31', 'COACH')).statusCode).toBe(403);
  });

  it('CS-01 / CS-03 adds extra classes, skipping holidays and clashes, with title and venue, audited', async () => {
    const res = await admin('POST', '/class-plan/sessions', extra({ dates: ['2026-12-03', '2026-12-04'] }));
    expect(res.statusCode, res.body).toBe(201);
    const [session] = await sessionsOn('2026-12-03');
    expect(res.json()).toEqual({ created: 1, sessionIds: [session!.id], skipped: [{ date: '2026-12-04', reason: 'HOLIDAY' }] });
    expect(session).toMatchObject({ origin: 'EXTRA', status: 'SCHEDULED' });
    expect((await admin('POST', '/class-plan/sessions', extra({ startTime: '10:30', endTime: '11:30' }))).json().skipped).toEqual([{ date: '2026-12-03', reason: 'CLASH' }]);
    expect((await admin('POST', '/class-plan/sessions', extra({ dates: ['2026-11-30'] }))).statusCode).toBe(422);
    expect((await admin('GET', '/class-plan?from=2026-12-01&to=2026-12-31')).json().details).toMatchObject([{ sessionId: session!.id, title: 'Extra drill', venue: 'Court 1' }]);
    expect(await ctx.prisma.auditLog.count({ where: { action: 'session.add' } })).toBeGreaterThan(0);
  });

  it('CS-02 refuses a paused batch', async () => {
    await ctx.prisma.batch.update({ where: { id: batchId }, data: { status: 'PAUSED' } });
    expect((await admin('POST', '/class-plan/sessions', extra())).json().code).toBe('BATCH_NOT_ACTIVE');
  });

  it('CS-04 completes only a class that has started', async () => {
    const [today] = await sessionsOn('2026-12-01'); // 16:00, still ahead at 10:00
    const r = await admin('POST', `/class-plan/sessions/${today!.id}/complete`); expect(r.statusCode, r.body).toBe(422);
  });

  describe('a coach completes a class', () => {
    let sessionId: string;
    beforeEach(async () => {
      sessionId = (await sessionsOn('2026-12-01'))[0]!.id;
      await call('GET', '/sessions', 'COACH'); // creates the coach's user by logging in
      const user = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'coach@test.local' } });
      const coach = await ctx.prisma.coach.create({ data: { userId: user.id, code: 'COACH-0001', joinedOn: new Date('2026-01-01') } });
      const res = await call('POST', '/coach-assignments', 'SUPER_COACH', { coachId: coach.id, role: 'COACH_1', sessionIds: [sessionId] });
      expect(res.statusCode, res.body).toBe(201);
    });
    afterEach(() => {
      clock.current = new Date('2026-12-01T04:30:00Z');
    });

    it('CS-04 still applies: not before the class has started', async () => {
      expect((await call('POST', `/class-plan/sessions/${sessionId}/complete`, 'COACH')).statusCode).toBe(422);
    });

    it('completes an assigned class and keeps highlights and notes for the parents', async () => {
      clock.current = new Date('2026-12-01T11:00:00Z'); // 16:30 IST, the class has started
      const res = await call('POST', `/class-plan/sessions/${sessionId}/complete`, 'COACH', { highlights: 'Learned to hop', notes: 'Bring water' });
      expect(res.statusCode, res.body).toBe(204);
      expect((await sessionsOn('2026-12-01'))[0]!.status).toBe('COMPLETED');
      const plan = (await admin('GET', '/class-plan?from=2026-12-01&to=2026-12-01')).json();
      expect(plan.details).toMatchObject([{ sessionId, highlights: 'Learned to hop', notes: 'Bring water' }]);
      const audit = await ctx.prisma.auditLog.findFirst({ where: { action: 'session.complete', entityId: sessionId } });
      expect(audit).not.toBeNull();
      expect((await call('POST', `/class-plan/sessions/${sessionId}/complete`, 'COACH')).statusCode).toBe(422); // already completed
    });

    it('a coach who is not on the class, a parent and a stranger cannot', async () => {
      clock.current = new Date('2026-12-01T11:00:00Z');
      await ctx.prisma.coachAssignment.deleteMany({});
      expect((await call('POST', `/class-plan/sessions/${sessionId}/complete`, 'COACH')).statusCode).toBe(403);
      expect((await call('POST', `/class-plan/sessions/${sessionId}/complete`, 'PARENT')).statusCode).toBe(403);
      expect((await call('POST', `/class-plan/sessions/${sessionId}/complete`, null)).statusCode).toBe(401);
    });
  });

  it('copies a day and keeps a note per day', async () => {
    expect((await admin('POST', '/class-plan/copy-day', { from: '2026-12-08', to: '2026-12-09' })).json()).toEqual({ created: 1, skipped: 0 });
    expect(await sessionsOn('2026-12-09')).toMatchObject([{ origin: 'EXTRA' }]);
    expect((await admin('POST', '/class-plan/copy-day', { from: '2026-12-07', to: '2026-12-09' })).json().code).toBe('NOTHING_TO_COPY');

    expect((await admin('PUT', '/class-plan/day-notes/2026-12-09', { note: 'Bring cones' })).statusCode).toBe(204);
    expect((await admin('GET', '/class-plan?from=2026-12-09&to=2026-12-09')).json().dayNotes).toEqual([{ date: '2026-12-09', note: 'Bring cones' }]);
    await admin('PUT', '/class-plan/day-notes/2026-12-09', { note: '  ' });
    expect((await admin('GET', '/class-plan?from=2026-12-09&to=2026-12-09')).json().dayNotes).toEqual([]);
  });
});
