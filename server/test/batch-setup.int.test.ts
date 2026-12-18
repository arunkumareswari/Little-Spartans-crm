import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CoachLeaveChecker } from '../src/modules/assignments/assignment.service.js';
import { FakeClock } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

// "Now" = Tue 1 Dec 2026, 10:00 IST. Batches run Tue/Thu 17:00-18:00 from today.
const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
const START = new Date('2026-12-01T04:30:00Z');

/** Meena is on approved leave on these days. */
const meenaLeave = new Set<string>();
let meena = '';
const leave: CoachLeaveChecker = {
  async onLeave(coachId, dates) {
    return coachId === meena ? dates.filter((d) => meenaLeave.has(d)) : [];
  },
};

let ctx: TestContext;
let centreA: string;
let centreB: string;
let programId: string;
let ravi: string;
let arun: string;

beforeAll(async () => {
  ctx = await createTestContext({}, { clock, coachLeave: leave });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});

const admin = async () => ({ cookie: await loginAs(ctx, 'ADMIN'), origin: WEB_ORIGIN });
type Method = 'GET' | 'POST' | 'PATCH';
const api = async (method: Method, url: string, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: await admin(), ...(payload ? { payload } : {}) });
const base = () => ({ programId, centerId: centreA, daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00', capacity: 6, validFrom: '2026-12-01' });

async function makeCoach(email: string, name: string, phone: string) {
  const res = await api('POST', '/coaches', { fullName: name, email, phone });
  expect(res.statusCode, res.body).toBe(201);
  return res.json().coach.id as string;
}

/** The live assignments of a batch's upcoming classes, by date. */
async function coachesByDate(batchId: string) {
  const rows = await ctx.prisma.coachAssignment.findMany({
    where: { status: 'ACTIVE', session: { batchId } },
    select: { coachId: true, role: true, session: { select: { sessionDate: true } } },
    orderBy: { session: { sessionDate: 'asc' } },
  });
  const out = new Map<string, Record<string, string>>();
  for (const r of rows) {
    const date = r.session.sessionDate.toISOString().slice(0, 10);
    out.set(date, { ...(out.get(date) ?? {}), [r.role]: r.coachId });
  }
  return out;
}
const sessionCount = (batchId: string) => ctx.prisma.session.count({ where: { batchId, status: 'SCHEDULED' } });

beforeEach(async () => {
  clock.current = new Date(START);
  meenaLeave.clear();
  await resetDatabase(ctx.prisma);
  centreA = (await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '#1063, Munusamy Salai, Chennai' } })).id;
  centreB = (await ctx.prisma.center.create({ data: { name: 'Anna Nagar', address: '12 Second Avenue, Chennai' } })).id;
  programId = (await ctx.prisma.program.create({ data: { name: 'Multi-Sports Movers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60, defaultSessionsTotal: 24 } })).id;
  ravi = await makeCoach('ravi@academy.test', 'Ravi Kumar', '98400 11111');
  meena = await makeCoach('meena@academy.test', 'Meena S', '98400 22222');
  arun = await makeCoach('arun@academy.test', 'Arun P', '98400 33333');
});

describe('a batch with regular coaches, a coach ratio and classes per term', () => {
  it('stores them and every generated class gets both coaches, except a day the coach is on leave', async () => {
    meenaLeave.add('2026-12-03');
    const res = await api('POST', '/batches', { ...base(), name: 'Movers KK', defaultCoachId: ravi, defaultCoach2Id: meena, kidsPerCoach: 3, sessionsPerTerm: 12 });
    expect(res.statusCode, res.body).toBe(201);
    const batch = res.json().batch;
    expect(batch).toMatchObject({ kidsPerCoach: 3, sessionsPerTerm: 12, defaultCoach: { id: ravi, name: 'Ravi Kumar' }, defaultCoach2: { id: meena, name: 'Meena S' } });

    const byDate = await coachesByDate(batch.id);
    expect(byDate.size).toBe(await sessionCount(batch.id));
    expect(byDate.get('2026-12-01')).toEqual({ COACH_1: ravi, COACH_2: meena });
    expect(byDate.get('2026-12-03')).toEqual({ COACH_1: ravi }); // Meena is on leave
    expect(byDate.get('2026-12-08')).toEqual({ COACH_1: ravi, COACH_2: meena });
  });

  it('a class that clashes with another of the coach’s classes is left for the admin to cover', async () => {
    const other = (await api('POST', '/batches', { ...base(), centerId: centreB, name: 'Movers Anna', daysOfWeek: [4], defaultCoachId: ravi })).json().batch.id;
    const res = await api('POST', '/batches', { ...base(), name: 'Movers KK', defaultCoachId: ravi });
    expect(res.statusCode, res.body).toBe(201);
    const byDate = await coachesByDate(res.json().batch.id);
    expect(byDate.get('2026-12-01')).toEqual({ COACH_1: ravi }); // Tuesday: free
    expect(byDate.has('2026-12-03')).toBe(false); // Thursday: Ravi is at Anna Nagar
    expect((await coachesByDate(other)).get('2026-12-03')).toEqual({ COACH_1: ravi });
  });

  it('enrolling a kid uses the batch’s classes per term instead of the program default', async () => {
    const batchId = (await api('POST', '/batches', { ...base(), name: 'Movers KK', sessionsPerTerm: 12 })).json().batch.id;
    const preview = await api('POST', '/enrolments/preview', { batchId, startDate: '2026-12-01', dob: '2022-03-10' });
    expect(preview.json()).toMatchObject({ sessionsTotal: 12, firstSessionDate: '2026-12-01', endDate: '2027-01-07' });
  });

  it.each([
    [{ defaultCoach2Id: 'MEENA' }, 'defaultCoachId'],
    [{ defaultCoachId: 'RAVI', defaultCoach2Id: 'RAVI' }, 'defaultCoach2Id'],
  ])('refuses %j', async (coaches, path) => {
    const ids: Record<string, string> = { RAVI: ravi, MEENA: meena };
    const body = Object.fromEntries(Object.entries(coaches).map(([k, v]) => [k, ids[v]]));
    const res = await api('POST', '/batches', { ...base(), name: 'Movers KK', ...body });
    expect(res.statusCode).toBe(400);
    expect(JSON.stringify(res.json())).toContain(path);
  });

  it('refuses a ratio or term outside the allowed range', async () => {
    expect((await api('POST', '/batches', { ...base(), name: 'A', kidsPerCoach: 0 })).statusCode).toBe(400);
    expect((await api('POST', '/batches', { ...base(), name: 'B', sessionsPerTerm: 201 })).statusCode).toBe(400);
  });
});

describe('changing the regular coach', () => {
  it('moves the upcoming classes to the new coach, keeps a hand-picked cover, and needs a reason', async () => {
    const batchId = (await api('POST', '/batches', { ...base(), name: 'Movers KK', defaultCoachId: ravi })).json().batch.id;
    const cover = await ctx.prisma.coachAssignment.findFirstOrThrow({ where: { status: 'ACTIVE', session: { batchId, sessionDate: new Date('2026-12-08') } } });
    expect((await api('PATCH', `/coach-assignments/${cover.id}`, { coachId: arun, confirm: true, reason: 'Ravi at a tournament' })).statusCode).toBe(200);

    expect((await api('PATCH', `/batches/${batchId}`, { defaultCoachId: meena })).statusCode).toBe(400); // no reason

    const res = await api('PATCH', `/batches/${batchId}`, { defaultCoachId: meena, confirm: true, reason: 'Ravi moved to Anna Nagar' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().batch.defaultCoach).toEqual({ id: meena, name: 'Meena S' });

    const byDate = await coachesByDate(batchId);
    expect(byDate.get('2026-12-01')).toEqual({ COACH_1: meena });
    expect(byDate.get('2026-12-08')).toEqual({ COACH_1: arun }); // the cover stays
    expect([...byDate.values()].some((c) => c.COACH_1 === ravi)).toBe(false);
    const ended = await ctx.prisma.coachAssignment.findFirstOrThrow({ where: { coachId: ravi, status: { not: 'ACTIVE' } } });
    expect(ended.removeReason).toContain('Ravi moved to Anna Nagar');
  });

  it('removing the regular coach takes them off the upcoming classes', async () => {
    const batchId = (await api('POST', '/batches', { ...base(), name: 'Movers KK', defaultCoachId: ravi })).json().batch.id;
    const res = await api('PATCH', `/batches/${batchId}`, { defaultCoachId: null, confirm: true, reason: 'Coach left' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().batch.defaultCoach).toBeNull();
    expect((await coachesByDate(batchId)).size).toBe(0);
  });

  it('setting a coach on an existing batch fills its upcoming classes', async () => {
    const batchId = (await api('POST', '/batches', { ...base(), name: 'Movers KK' })).json().batch.id;
    expect((await coachesByDate(batchId)).size).toBe(0);
    const res = await api('PATCH', `/batches/${batchId}`, { defaultCoachId: ravi, kidsPerCoach: 6, confirm: true, reason: 'Ravi takes this batch' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().batch.kidsPerCoach).toBe(6);
    expect((await coachesByDate(batchId)).size).toBe(await sessionCount(batchId));
  });

  it('the nightly job gives the new classes the regular coach', async () => {
    const batchId = (await api('POST', '/batches', { ...base(), name: 'Movers KK', defaultCoachId: ravi })).json().batch.id;
    const before = await sessionCount(batchId);
    clock.current = new Date('2026-12-15T04:30:00Z');
    const { SessionGenerator } = await import('../src/modules/scheduling/session-generator.js');
    const { PrismaUnitOfWork } = await import('../src/db/unit-of-work.js');
    await new SessionGenerator(clock, leave).extendAll(new PrismaUnitOfWork(ctx.prisma));
    const after = await sessionCount(batchId);
    expect(after).toBeGreaterThan(before);
    const upcoming = await ctx.prisma.session.count({ where: { batchId, status: 'SCHEDULED', startAt: { gt: clock.current } } });
    const assigned = await ctx.prisma.coachAssignment.count({ where: { status: 'ACTIVE', coachId: ravi, session: { batchId, startAt: { gt: clock.current } } } });
    expect(assigned).toBe(upcoming);
  });
});
