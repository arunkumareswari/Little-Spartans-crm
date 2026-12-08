// CC-01: check-then-insert writes run under a row lock, so two requests at the same moment
// cannot both take the last seat or put one coach in two places at once.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { FakeClock } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

// Tue 1 Dec 2026, 10:00 IST.
const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
let ctx: TestContext;
let programId: string;
let centreA: string;
let centreB: string;
let home: { id: string; items: Array<{ id: string; sessionDate: string }> };

beforeAll(async () => {
  ctx = await createTestContext({}, { clock });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});

const as = async (role: RoleName) => ({ cookie: await loginAs(ctx, role), origin: WEB_ORIGIN });
const api = (method: 'GET' | 'POST' | 'PUT', url: string, headers: Record<string, string>, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers, ...(payload ? { payload } : {}) });

async function makeBatch(name: string, centerId: string, days: number[], capacity: number) {
  const admin = await as('ADMIN');
  const res = await api('POST', '/batches', admin, { programId, centerId, name, daysOfWeek: days, startTime: '17:00', endTime: '18:00', capacity, validFrom: '2026-12-01' });
  expect(res.statusCode, res.body).toBe(201);
  const id = res.json().batch.id as string;
  const items = (await api('GET', `/sessions?from=2026-12-01&to=2026-12-20&batchId=${id}`, admin)).json().items as Array<{ id: string; sessionDate: string }>;
  return { id, items };
}

/** A kid on the home batch with one make-up credit (absent on 1 Dec). */
async function kidWithCredit(code: string, name: string): Promise<string> {
  const child = await ctx.prisma.child.create({ data: { code, firstName: name, dob: new Date('2022-06-01') } });
  await ctx.prisma.enrolment.create({
    data: {
      childId: child.id, batchId: home.id, programId, startDate: new Date('2026-12-01'), firstSessionDate: new Date('2026-12-01'), baseEndDate: new Date('2027-03-01'), endDate: new Date('2027-03-01'),
      sessionsTotal: 24, activatedBy: (await ctx.prisma.user.findFirstOrThrow()).id,
    },
  });
  const first = home.items.find((s) => s.sessionDate === '2026-12-01')!.id;
  const res = await api('PUT', '/attendance/batch', await as('ADMIN'), { sessionId: first, entries: [{ childId: child.id, status: 'ABSENT' }] });
  expect(res.statusCode, res.body).toBe(200);
  return child.id;
}

const codes = (responses: Array<{ statusCode: number; json: () => { code?: string } }>) =>
  responses.map((r) => (r.statusCode < 300 ? 'OK' : r.json().code)).sort();

beforeEach(async () => {
  clock.current = new Date('2026-12-01T04:30:00Z');
  await resetDatabase(ctx.prisma);
  centreA = (await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '#1063, Munusamy Salai, Chennai' } })).id;
  centreB = (await ctx.prisma.center.create({ data: { name: 'Anna Nagar', address: '12 Second Avenue, Chennai' } })).id;
  programId = (await ctx.prisma.program.create({ data: { name: 'Movers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60, defaultSessionsTotal: 24 } })).id;
  home = await makeBatch('Movers KK', centreA, [2, 4], 20);
});

describe('CC-01 last seat', () => {
  it('two kids enrolled into a one-seat batch at once: one gets it, the other gets BATCH_FULL', async () => {
    const small = await makeBatch('Movers Anna', centreB, [3, 5], 1);
    const kids = await Promise.all(['Aarav', 'Diya'].map((n, i) => ctx.prisma.child.create({ data: { code: `LS-2026-000${i + 1}`, firstName: n, dob: new Date('2022-06-01') } })));
    const admin = await as('ADMIN');
    const results = await Promise.all(kids.map((k) => api('POST', `/kids/${k.id}/enrolments`, admin, { batchId: small.id, startDate: '2026-12-02' })));
    expect(codes(results), results.map((r) => r.body).join('\n')).toEqual(['BATCH_FULL', 'OK']);
    expect(await ctx.prisma.enrolment.count({ where: { batchId: small.id } })).toBe(1);
  });

  it('two make-up bookings for the last seat of a session: only one is placed', async () => {
    const small = await makeBatch('Movers Anna', centreB, [3, 5], 1);
    const kids = [await kidWithCredit('LS-2026-0001', 'Aarav'), await kidWithCredit('LS-2026-0002', 'Diya')];
    const sessionId = small.items.find((s) => s.sessionDate === '2026-12-04')!.id;
    const admin = await as('ADMIN');
    const results = await Promise.all(kids.map((childId) => api('POST', '/compensations', admin, { childId, sessionId })));
    expect(codes(results), results.map((r) => r.body).join('\n')).toEqual(['OK', 'SESSION_FULL']);
    expect(await ctx.prisma.compensationBooking.count({ where: { targetSessionId: sessionId } })).toBe(1);
  });

  it('two kids placed into a one-seat make-up slot at once: only one is placed', async () => {
    const admin = await as('ADMIN');
    const slot = await api('POST', '/compensation-slots', admin, { centerId: centreA, programId, batchLabel: 'Make-up A', date: '2026-12-12', startTime: '08:00', endTime: '09:00', capacity: 1 });
    expect(slot.statusCode, slot.body).toBe(201);
    const slotId = slot.json().id as string;
    const kids = [await kidWithCredit('LS-2026-0001', 'Aarav'), await kidWithCredit('LS-2026-0002', 'Diya')];
    const results = await Promise.all(kids.map((childId) => api('POST', `/compensation-slots/${slotId}/allocate`, admin, { childId })));
    expect(codes(results), results.map((r) => r.body).join('\n')).toEqual(['OK', 'SESSION_FULL']);
    expect(await ctx.prisma.compensationSlotBooking.count({ where: { slotId } })).toBe(1);
  });
});

describe('CC-01 coach in two places', () => {
  it('one coach assigned to two same-time batches at once: one succeeds, the other gets COACH_CLASH', async () => {
    const other = await makeBatch('Movers Anna', centreB, [2, 4], 20); // same days and time as home
    const coach = await api('POST', '/coaches', await as('ADMIN'), { fullName: 'Ravi Kumar', email: 'ravi@academy.test', phone: '98400 11111' });
    expect(coach.statusCode, coach.body).toBe(201);
    const coachId = coach.json().coach.id as string;
    const sc = await as('SUPER_COACH');
    const body = { coachId, role: 'COACH_1', from: '2026-12-01', to: '2026-12-15' };
    const results = await Promise.all([home.id, other.id].map((batchId) => api('POST', '/coach-assignments', sc, { ...body, batchId })));
    expect(codes(results), results.map((r) => r.body).join('\n')).toEqual(['COACH_CLASH', 'OK']);
  });
});
