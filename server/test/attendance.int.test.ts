import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { FakeClock } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

// Tuesday 1 Dec 2026, 10:00 IST. The batch runs Tue and Thu 17:00-18:00.
const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
const START = new Date('2026-12-01T04:30:00Z');
let ctx: TestContext;
let batchId: string;
let tue: string; // 1 Dec
let thu: string; // 3 Dec
let thu10: string; // 10 Dec
let aarav: string;
let diya: string;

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
const mark = (role: RoleName, sessionId: string, entries: Array<{ childId: string; status: string }>, reason?: string) =>
  as(role).then((h) => api('PUT', '/attendance/batch', h, { sessionId, entries, ...(reason ? { reason } : {}) }));

async function kid(code: string, firstName: string, enrolFrom: string, enrolTo: string): Promise<string> {
  const child = await ctx.prisma.child.create({ data: { code, firstName, dob: new Date('2022-01-01') } });
  await ctx.prisma.enrolment.create({
    data: {
      childId: child.id, batchId, programId: (await ctx.prisma.batch.findUniqueOrThrow({ where: { id: batchId } })).programId,
      startDate: new Date(enrolFrom), firstSessionDate: new Date(enrolFrom), baseEndDate: new Date(enrolTo), endDate: new Date(enrolTo), sessionsTotal: 24,
      activatedBy: (await ctx.prisma.user.findFirstOrThrow()).id,
    },
  });
  return child.id;
}

beforeEach(async () => {
  clock.current = new Date(START);
  await resetDatabase(ctx.prisma);
  const center = await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '#1063, Munusamy Salai, Chennai' } });
  const admin = await as('ADMIN');
  const program = await ctx.prisma.program.create({ data: { name: 'Movers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60, defaultSessionsTotal: 24 } });
  batchId = (await api('POST', '/batches', admin, { programId: program.id, centerId: center.id, name: 'Movers KK', daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00', capacity: 10, validFrom: '2026-12-01' })).json().batch.id;

  await as('COACH');
  const coachUser = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'coach@test.local' } });
  const coach = await ctx.prisma.coach.create({ data: { userId: coachUser.id, code: 'COACH-0001', joinedOn: new Date('2026-01-01') } });
  const sessions = (await api('GET', `/sessions?from=2026-12-01&to=2026-12-15&batchId=${batchId}`, admin)).json().items as Array<{ id: string; sessionDate: string }>;
  tue = sessions.find((s) => s.sessionDate === '2026-12-01')!.id;
  thu = sessions.find((s) => s.sessionDate === '2026-12-03')!.id;
  thu10 = sessions.find((s) => s.sessionDate === '2026-12-10')!.id;
  // The coach is assigned to the first two sessions only.
  const sc = await as('SUPER_COACH');
  for (const id of [tue, thu]) {
    const res = await api('POST', '/coach-assignments', sc, { coachId: coach.id, role: 'COACH_1', sessionIds: [id] });
    expect(res.statusCode, res.body).toBe(201);
  }
  aarav = await kid('LS-2026-0001', 'Aarav', '2026-12-01', '2027-03-01');
  diya = await kid('LS-2026-0002', 'Diya', '2026-12-08', '2027-03-01'); // starts after the first Thursday
});

describe('roster', () => {
  it('lists the kids enrolled on that date, all unmarked, with a summary', async () => {
    const res = await api('GET', `/sessions/${tue}/roster`, await as('COACH'));
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body.rows.map((r: { name: string }) => r.name)).toEqual(['Aarav']);
    expect(body.summary).toEqual({ total: 1, present: 0, absent: 0, unmarked: 1 });
    expect(body.canMark).toBe(true);
    // Diya's enrolment starts 8 Dec, so she is on the 10 Dec roster only.
    const later = (await api('GET', `/sessions/${thu10}/roster`, await as('ADMIN'))).json();
    expect(later.rows.map((r: { name: string }) => r.name)).toEqual(['Aarav', 'Diya']);
  });

  it("shows the coach each kid's date of birth, gender, special-needs flag and the primary parent", async () => {
    const parentUser = await ctx.prisma.user.create({ data: { email: 'asha@test.local', fullName: 'Asha K', passwordHash: 'x', status: 'ACTIVE' } });
    const asha = await ctx.prisma.parent.create({ data: { userId: parentUser.id, fullName: 'Asha K', phoneE164: '+919876543210', relationship: 'MOTHER' } });
    await ctx.prisma.guardianship.create({ data: { parentId: asha.id, childId: aarav, isPrimary: true } });
    await ctx.prisma.child.update({ where: { id: aarav }, data: { gender: 'MALE', specialNeeds: true } });
    const row = (await api('GET', `/sessions/${tue}/roster`, await as('COACH'))).json().rows[0];
    expect(row.profile).toEqual({ dob: '2022-01-01', gender: 'MALE', specialNeeds: true, parentName: 'Asha K', parentPhone: '+919876543210' });
    // A kid without a parent on file still lists, with no parent.
    const later = (await api('GET', `/sessions/${thu10}/roster`, await as('ADMIN'))).json();
    expect(later.rows.find((r: { name: string }) => r.name === 'Diya').profile).toMatchObject({ parentName: null, parentPhone: null });
  });

  it('a coach sees only sessions they are assigned to; a parent cannot read', async () => {
    expect((await api('GET', `/sessions/${thu10}/roster`, await as('COACH'))).statusCode).toBe(403);
    expect((await api('GET', `/sessions/${tue}/roster`, await as('PARENT'))).statusCode).toBe(403);
    expect((await api('GET', `/sessions/${thu10}/roster`, await as('SUPER_COACH'))).statusCode).toBe(200);
  });
});

describe('marking', () => {
  it('AT-02 an assigned coach marks inside the window and the roster shows it', async () => {
    const res = await mark('COACH', tue, [{ childId: aarav, status: 'PRESENT' }]);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ saved: 1 });
    const roster = (await api('GET', `/sessions/${tue}/roster`, await as('ADMIN'))).json();
    expect(roster.rows[0]).toMatchObject({ name: 'Aarav', status: 'PRESENT' });
    expect(roster.summary).toEqual({ total: 1, present: 1, absent: 0, unmarked: 0 });
  });

  it('AT-02 the day before and the day after are allowed; two days away is not', async () => {
    // Thursday 3 Dec session: Tue 1 Dec is two days before.
    const early = await mark('COACH', thu, [{ childId: aarav, status: 'PRESENT' }]);
    expect(early.statusCode).toBe(422);
    expect(early.json().code).toBe('OUTSIDE_MARKING_WINDOW');
    clock.current = new Date('2026-12-02T04:30:00Z'); // Wed: the day before
    expect((await mark('COACH', thu, [{ childId: aarav, status: 'PRESENT' }])).statusCode).toBe(200);
    clock.current = new Date('2026-12-05T04:30:00Z'); // Sat: two days after
    expect((await mark('COACH', thu, [{ childId: aarav, status: 'ABSENT' }])).statusCode).toBe(422);
  });

  it('AT-02 a coach cannot mark a session they are not assigned to', async () => {
    clock.current = new Date('2026-12-10T04:30:00Z');
    expect((await mark('COACH', thu10, [{ childId: aarav, status: 'PRESENT' }])).statusCode).toBe(403);
  });

  it('AT-03 a cancelled session cannot be marked', async () => {
    await api('POST', `/sessions/${tue}/cancel`, await as('ADMIN'), { confirm: true, reason: 'Rain' });
    const res = await mark('ADMIN', tue, [{ childId: aarav, status: 'PRESENT' }]);
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('SESSION_NOT_MARKABLE');
  });

  it('AT-04 only kids on the roster; no kid twice', async () => {
    const notYet = await mark('COACH', tue, [{ childId: diya, status: 'PRESENT' }]);
    expect(notYet.statusCode).toBe(422);
    expect(notYet.json().code).toBe('NOT_ON_ROSTER');
    const twice = await mark('COACH', tue, [{ childId: aarav, status: 'PRESENT' }, { childId: aarav, status: 'ABSENT' }]);
    expect(twice.json().code).toBe('DUPLICATE_KID');
  });

  it('re-marking the same value saves nothing; a coach can correct a mark', async () => {
    await mark('COACH', tue, [{ childId: aarav, status: 'PRESENT' }]);
    expect((await mark('COACH', tue, [{ childId: aarav, status: 'PRESENT' }])).json()).toEqual({ saved: 0 });
    expect((await mark('COACH', tue, [{ childId: aarav, status: 'ABSENT' }])).json()).toEqual({ saved: 1 });
    const row = await ctx.prisma.attendance.findFirstOrThrow({ where: { sessionId: tue } });
    expect(row).toMatchObject({ status: 'ABSENT', version: 2, overrideReason: null });
  });

  it('AT-05 the Admin can mark any session; changing a mark needs a reason and is audited as an override', async () => {
    expect((await mark('ADMIN', thu10, [{ childId: aarav, status: 'PRESENT' }])).statusCode).toBe(200);
    const noReason = await mark('ADMIN', thu10, [{ childId: aarav, status: 'ABSENT' }]);
    expect(noReason.statusCode).toBe(422);
    expect(noReason.json().code).toBe('REASON_REQUIRED');
    expect((await mark('ADMIN', thu10, [{ childId: aarav, status: 'ABSENT' }], 'Marked by mistake')).statusCode).toBe(200);
    const roster = (await api('GET', `/sessions/${thu10}/roster`, await as('ADMIN'))).json();
    expect(roster.rows.find((r: { name: string }) => r.name === 'Aarav')).toMatchObject({ status: 'ABSENT', overridden: true });
    const audit = await ctx.prisma.auditLog.findMany({ where: { entityId: thu10 }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => a.action)).toEqual(['attendance.mark', 'attendance.override']);
    expect(audit[1]).toMatchObject({ reason: 'Marked by mistake' });
  });

  it('only Admin and coach hold attendance:mark', async () => {
    expect((await mark('SUPER_COACH', tue, [{ childId: aarav, status: 'PRESENT' }])).statusCode).toBe(403);
    expect((await mark('PARENT', tue, [{ childId: aarav, status: 'PRESENT' }])).statusCode).toBe(403);
  });

  it('a session with marks is cancelled, not deleted, when the batch schedule changes (S-32)', async () => {
    await mark('COACH', tue, [{ childId: aarav, status: 'PRESENT' }]);
    const deps = await ctx.container.attendanceService['repos'].attendance.hasDependents([tue, thu]);
    expect([...deps]).toEqual([tue]);
  });
});

describe('attendance list', () => {
  it('filters by session, kid and status; a coach only sees their sessions', async () => {
    await mark('COACH', tue, [{ childId: aarav, status: 'ABSENT' }]);
    const all = (await api('GET', `/attendance?childId=${aarav}`, await as('ADMIN'))).json().items;
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ status: 'ABSENT', child: { code: 'LS-2026-0001' }, session: { sessionDate: '2026-12-01', center: { name: 'KK Nagar' } } });
    expect((await api('GET', '/attendance?status=PRESENT', await as('SUPER_COACH'))).json().items).toHaveLength(0);
    expect((await api('GET', '/attendance', await as('COACH'))).json().items).toHaveLength(1);
    expect((await api('GET', '/attendance', await as('PARENT'))).statusCode).toBe(403);
  });

  it('gives the age in months and the gender, never the date of birth (Super Coach register)', async () => {
    await ctx.prisma.child.update({ where: { id: aarav }, data: { gender: 'MALE' } });
    await mark('COACH', tue, [{ childId: aarav, status: 'PRESENT' }]);
    const [row] = (await api('GET', `/attendance?childId=${aarav}`, await as('SUPER_COACH'))).json().items;
    expect(row.child).toEqual({ id: aarav, code: 'LS-2026-0001', name: expect.any(String), ageMonths: 59, gender: 'MALE' });
  });
});

describe('attendance overview', () => {
  it('counts expected, present, absent and unmarked per centre, class and day, up to today', async () => {
    await mark('COACH', tue, [{ childId: aarav, status: 'PRESENT' }]);
    clock.current = new Date('2026-12-03T14:00:00Z'); // Thu evening: the Tuesday session is over, Thursday too
    await mark('ADMIN', thu, [{ childId: aarav, status: 'ABSENT' }]);
    const res = await api('GET', '/attendance/summary?from=2026-12-01&to=2026-12-31', await as('SUPER_COACH'));
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body.totals).toMatchObject({ sessions: 2, expected: 2, present: 1, absent: 1, unmarked: 0, ratePct: 50 });
    expect(body.byCenter).toHaveLength(1);
    expect(body.byCenter[0]).toMatchObject({ centerName: 'KK Nagar', sessions: 2 });
    expect(body.byBatch[0]).toMatchObject({ batchName: 'Movers KK', present: 1, absent: 1 });
    expect(body.daily.map((d: { date: string }) => d.date)).toEqual(['2026-12-01', '2026-12-03']);
  });

  it('a session nobody marked counts the enrolled kids as unmarked, and the future is ignored', async () => {
    clock.current = new Date('2026-12-02T04:30:00Z');
    const body = (await api('GET', '/attendance/summary?from=2026-12-01&to=2026-12-31', await as('ADMIN'))).json();
    expect(body.totals).toMatchObject({ sessions: 1, expected: 1, present: 0, absent: 0, unmarked: 1, ratePct: null });
  });

  it('is for Admin and Super Coach only; the range is capped', async () => {
    expect((await api('GET', '/attendance/summary?from=2026-12-01&to=2026-12-31', await as('COACH'))).statusCode).toBe(403);
    expect((await api('GET', '/attendance/summary?from=2026-12-01&to=2026-12-31', await as('PARENT'))).statusCode).toBe(403);
    expect((await api('GET', '/attendance/summary?from=2026-01-01&to=2026-12-31', await as('ADMIN'))).statusCode).toBe(400);
  });
});

describe('approval (AT-06, AT-07)', () => {
  const review = async (role: RoleName, attendanceIds: string[], decision: string, note?: string) =>
    api('POST', '/attendance/review', await as(role), { attendanceIds, decision, confirm: true, ...(note ? { note } : {}) });
  const idOf = async (sessionId: string) => (await ctx.prisma.attendance.findFirstOrThrow({ where: { sessionId, childId: aarav } })).id;
  const credits = () => ctx.prisma.compensationCredit.count();

  beforeEach(() => {
    clock.current = new Date('2026-12-01T12:00:00Z');
  });

  it("AT-06 a coach's mark waits; the make-up credit comes with the approval", async () => {
    expect((await mark('COACH', tue, [{ childId: aarav, status: 'ABSENT' }])).statusCode).toBe(200);
    const id = await idOf(tue);
    const list = (await api('GET', `/attendance?sessionId=${tue}`, await as('ADMIN'))).json().items;
    expect(list[0]).toMatchObject({ approvalStatus: 'PENDING' });
    expect(await credits()).toBe(0);
    const res = await review('ADMIN', [id], 'APPROVE');
    expect(res.json(), res.body).toEqual({ reviewed: 1 });
    expect(await credits()).toBe(1);
    const again = await mark('COACH', tue, [{ childId: aarav, status: 'PRESENT' }]);
    expect(again.json().code).toBe('ALREADY_APPROVED');
    expect(await ctx.prisma.auditLog.count({ where: { action: 'attendance.approve' } })).toBe(1);
  });

  it('AT-07 rejecting needs a reason; the coach sends it again; an approved mark cannot be rejected', async () => {
    await mark('COACH', tue, [{ childId: aarav, status: 'ABSENT' }]);
    const id = await idOf(tue);
    expect((await review('ADMIN', [id], 'REJECT')).json().code).toBe('REASON_REQUIRED');
    expect((await review('ADMIN', [id], 'REJECT', 'Check again')).statusCode).toBe(200);
    expect(await credits()).toBe(0);
    expect((await mark('COACH', tue, [{ childId: aarav, status: 'ABSENT' }])).json()).toEqual({ saved: 1 });
    expect(await ctx.prisma.attendance.findUniqueOrThrow({ where: { id } })).toMatchObject({ approvalStatus: 'PENDING', reviewNote: null });
    await review('ADMIN', [id], 'APPROVE');
    expect((await review('ADMIN', [id], 'REJECT', 'Late change')).json().code).toBe('ALREADY_APPROVED');
  });

  it('only the Admin reviews', async () => {
    for (const role of ['COACH', 'SUPER_COACH', 'PARENT'] as const) {
      expect((await review(role, ['00000000-0000-7000-8000-000000000000'], 'APPROVE')).statusCode, role).toBe(403);
    }
    const anonymous = await api('POST', '/attendance/review', { origin: WEB_ORIGIN }, { attendanceIds: ['00000000-0000-7000-8000-000000000000'], decision: 'APPROVE', confirm: true });
    expect(anonymous.statusCode).toBe(401);
  });
});
