import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { FakeClock } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

// Tue 1 Dec 2026, 10:00 IST. Batch A (Tue, Thu 17:00) is the kid's own class; batch B (Wed, Fri 17:00) is elsewhere.
const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
const START = new Date('2026-12-01T04:30:00Z');
let ctx: TestContext;
let batchA: string;
let batchB: string;
let programId: string;
let centerB: string;
let sessionsA: Array<{ id: string; sessionDate: string }>;
let sessionsB: Array<{ id: string; sessionDate: string }>;
let aarav: string;

beforeAll(async () => {
  ctx = await createTestContext({}, { clock });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});

const as = async (role: RoleName) => ({ cookie: await loginAs(ctx, role), origin: WEB_ORIGIN });
type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
const api = (method: Method, url: string, headers: Record<string, string>, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers, ...(payload ? { payload } : {}) });
const mark = async (sessionId: string, childId: string, status: string, reason?: string) =>
  api('PUT', '/attendance/batch', await as('ADMIN'), { sessionId, entries: [{ childId, status }], ...(reason ? { reason } : {}) });
const assign = async (childId: string, sessionId: string) => api('POST', '/compensations', await as('ADMIN'), { childId, sessionId });
const sessionOn = (list: Array<{ id: string; sessionDate: string }>, date: string) => list.find((s) => s.sessionDate === date)!.id;
const credits = async (status?: string) => (await api('GET', `/compensation-credits${status ? `?status=${status}` : ''}`, await as('ADMIN'))).json().items;

async function kid(code: string, name: string, batch: string, dob = '2022-06-01'): Promise<string> {
  const child = await ctx.prisma.child.create({ data: { code, firstName: name, dob: new Date(dob) } });
  await ctx.prisma.enrolment.create({
    data: {
      childId: child.id, batchId: batch, programId, startDate: new Date('2026-12-01'), firstSessionDate: new Date('2026-12-01'), baseEndDate: new Date('2027-03-01'), endDate: new Date('2027-03-01'),
      sessionsTotal: 24, activatedBy: (await ctx.prisma.user.findFirstOrThrow()).id,
    },
  });
  return child.id;
}

async function makeBatch(name: string, centerId: string, days: number[], capacity: number, program = programId) {
  const id = (await api('POST', '/batches', await as('ADMIN'), { programId: program, centerId, name, daysOfWeek: days, startTime: '17:00', endTime: '18:00', capacity, validFrom: '2026-12-01' })).json().batch.id as string;
  const items = (await api('GET', `/sessions?from=2026-12-01&to=2026-12-20&batchId=${id}`, await as('ADMIN'))).json().items as Array<{ id: string; sessionDate: string }>;
  return { id, items };
}

beforeEach(async () => {
  clock.current = new Date(START);
  await resetDatabase(ctx.prisma);
  const centerA = (await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '#1063, Munusamy Salai, Chennai' } })).id;
  centerB = (await ctx.prisma.center.create({ data: { name: 'Anna Nagar', address: '12 Second Avenue, Chennai' } })).id;
  programId = (await ctx.prisma.program.create({ data: { name: 'Movers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60, defaultSessionsTotal: 24 } })).id;
  await as('ADMIN');
  const a = await makeBatch('Movers KK', centerA, [2, 4], 10);
  const b = await makeBatch('Movers Anna', centerB, [3, 5], 10);
  batchA = a.id; sessionsA = a.items;
  batchB = b.id; sessionsB = b.items;
  aarav = await kid('LS-2026-0001', 'Aarav', batchA);
});

const enrolmentOf = async (childId: string) => (await ctx.prisma.enrolment.findFirstOrThrow({ where: { childId } })).id;
const move = async (from: string, to: string, role: RoleName = 'SUPER_COACH') =>
  api('POST', '/class-moves', await as(role), { enrolmentId: await enrolmentOf(aarav), fromSessionId: from, toSessionId: to });
const roster = async (sessionId: string) => ((await api('GET', `/sessions/${sessionId}/roster`, await as('ADMIN'))).json().rows as Array<{ childId: string; kind: string }>).map((r) => r.kind);

describe('one class at another location (MV-01..MV-03)', () => {
  const own = () => sessionOn(sessionsA, '2026-12-03');
  const there = () => sessionOn(sessionsB, '2026-12-04');

  it('offers only the same program at another location', async () => {
    const res = await api('GET', `/class-moves/options?enrolmentId=${await enrolmentOf(aarav)}&fromSessionId=${own()}`, await as('SUPER_COACH'));
    expect(res.statusCode).toBe(200);
    const other = res.json().other as Array<{ batch: { id: string } }>;
    expect(other.length).toBeGreaterThan(0);
    expect(other.every((c) => c.batch.id === batchB)).toBe(true);
    const kids = await api('GET', '/class-moves/kids?search=aar', await as('SUPER_COACH'));
    expect(kids.json().items).toHaveLength(1);
  });

  it('puts the kid on the other register for that date only, and takes the mark there', async () => {
    expect((await move(own(), there())).statusCode).toBe(201);
    expect(await roster(own())).toEqual([]);
    expect(await roster(there())).toEqual(['MOVED']);
    expect(await roster(sessionOn(sessionsA, '2026-12-08'))).toEqual(['REGULAR']);
    expect((await mark(own(), aarav, 'PRESENT')).statusCode).toBe(422);
    expect((await mark(there(), aarav, 'ABSENT')).statusCode).toBe(200);
    expect(await credits()).toHaveLength(1); // an absence there still earns the make-up class
    const days = (await api('GET', `/enrolments/${await enrolmentOf(aarav)}/classes`, await as('ADMIN'))).json().items as Array<{ date: string; status: string; place: string | null }>;
    expect(days.find((d) => d.date === '2026-12-04')).toMatchObject({ status: 'ABSENT', place: 'Movers Anna, Anna Nagar' });
    expect(days.some((d) => d.date === '2026-12-03')).toBe(false);
  });

  it('can be undone, and the kid is back in their own class', async () => {
    const id = (await move(own(), there(), 'ADMIN')).json().id as string;
    expect((await move(own(), there())).statusCode).toBe(422);
    expect((await api('POST', `/class-moves/${id}/cancel`, await as('SUPER_COACH'))).statusCode).toBe(200);
    expect(await roster(own())).toEqual(['REGULAR']);
    expect(await roster(there())).toEqual([]);
    expect((await move(own(), there())).statusCode).toBe(201);
  });

  it('refuses a full class, a marked class and other roles', async () => {
    for (const role of ['COACH', 'PARENT'] as const) expect((await move(own(), there(), role)).statusCode).toBe(403);
    await ctx.prisma.batch.update({ where: { id: batchB }, data: { capacity: 1 } });
    await kid('LS-2026-0002', 'Diya', batchB);
    expect((await move(own(), there())).statusCode).toBe(422);
    await mark(sessionOn(sessionsA, '2026-12-01'), aarav, 'PRESENT');
    expect((await move(sessionOn(sessionsA, '2026-12-01'), there())).statusCode).toBe(422);
  });
});
