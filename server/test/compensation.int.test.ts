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

describe('credits (CP-01, BR-15)', () => {
  it('an ABSENT mark earns one credit that lasts until the enrolment ends; PRESENT earns none', async () => {
    await mark(sessionOn(sessionsA, '2026-12-01'), aarav, 'PRESENT');
    expect(await credits()).toHaveLength(0);
    await mark(sessionOn(sessionsA, '2026-12-03'), aarav, 'ABSENT');
    const list = await credits();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ status: 'AVAILABLE', spendable: true, expiresOn: '2027-03-01', child: { code: 'LS-2026-0001' }, missed: { sessionDate: '2026-12-03' } });
  });

  it('an absence on a plan without compensation (Monthly) earns no credit', async () => {
    const plan = await ctx.prisma.membershipPlan.create({ data: { name: 'Monthly Plan', priceInr: 3000, durationMonths: 1, registrationFeeInr: 1000, compensationAllowed: false } });
    await ctx.prisma.enrolment.updateMany({ where: { childId: aarav }, data: { planId: plan.id } });
    await mark(sessionOn(sessionsA, '2026-12-03'), aarav, 'ABSENT');
    expect(await credits()).toHaveLength(0);
  });

  it('CP-13 Quarterly at 2 a week makes up 2 classes at most, until the extra week is over', async () => {
    const plan = await ctx.prisma.membershipPlan.create({ data: { name: 'Quarterly Plan', priceInr: 7500, durationMonths: 3, registrationFeeInr: 1000, paidWeeks: 12, extraWeeks: 1 } });
    await ctx.prisma.enrolment.updateMany({ where: { childId: aarav }, data: { planId: plan.id } });
    const [first, second, third] = ['2026-12-01', '2026-12-03', '2026-12-08'].map((d) => sessionOn(sessionsA, d)) as [string, string, string];
    const live = async () => (await credits()).filter((c: { status: string }) => c.status === 'AVAILABLE').map((c: { missed: { sessionDate: string }; expiresOn: string }) => [c.missed.sessionDate, c.expiresOn]).sort();
    clock.current = new Date('2026-12-08T14:00:00Z');
    for (const s of [first, second, third]) expect((await mark(s, aarav, 'ABSENT')).statusCode).toBe(200);
    expect(await live()).toEqual([['2026-12-01', '2027-03-08'], ['2026-12-03', '2027-03-08']]); // ends 1 Mar + 1 week
    // the first was a mistake: the third absence takes its place, and the first cannot come back as a third credit
    await mark(first, aarav, 'PRESENT', 'Came late');
    expect((await live()).map((c: string[]) => c[0])).toEqual(['2026-12-03', '2026-12-08']);
    await mark(first, aarav, 'ABSENT', 'Was not there');
    expect(await live()).toHaveLength(2);
  });

  it('a plan without extra weeks earns no credit', async () => {
    const plan = await ctx.prisma.membershipPlan.create({ data: { name: 'Strikers Quarterly', priceInr: 6000, durationMonths: 3, registrationFeeInr: 1000, paidWeeks: 12, extraWeeks: 0 } });
    await ctx.prisma.enrolment.updateMany({ where: { childId: aarav }, data: { planId: plan.id } });
    await mark(sessionOn(sessionsA, '2026-12-01'), aarav, 'ABSENT');
    expect(await credits()).toHaveLength(0);
  });

  it('a holiday that moves the end date moves the credit with it', async () => {
    await mark(sessionOn(sessionsA, '2026-12-01'), aarav, 'ABSENT');
    const before = (await credits())[0].expiresOn;
    expect((await api('POST', '/holidays', await as('ADMIN'), { scope: 'GLOBAL', dateFrom: '2026-12-10', dateTo: '2026-12-10', reason: 'PUBLIC' })).statusCode).toBe(201);
    const enrolment = await ctx.prisma.enrolment.findFirstOrThrow({ where: { childId: aarav } });
    expect(enrolment.endDate.toISOString().slice(0, 10)).not.toBe(before);
    expect((await credits())[0].expiresOn).toBe(enrolment.endDate.toISOString().slice(0, 10));
  });

  it('changing ABSENT to PRESENT voids an unspent credit; back to ABSENT brings it back', async () => {
    const s = sessionOn(sessionsA, '2026-12-01');
    await mark(s, aarav, 'ABSENT');
    await mark(s, aarav, 'PRESENT', 'Was here after all');
    expect((await credits())[0].status).toBe('VOID');
    await mark(s, aarav, 'ABSENT', 'Left early, not present');
    expect((await credits())[0].status).toBe('AVAILABLE');
    expect(await ctx.prisma.compensationCredit.count()).toBe(1);
  });

  it('a credit past its end date shows as EXPIRED', async () => {
    await mark(sessionOn(sessionsA, '2026-12-01'), aarav, 'ABSENT');
    await ctx.prisma.compensationCredit.updateMany({ data: { expiresOn: new Date('2026-11-30') } });
    expect((await credits())[0]).toMatchObject({ status: 'EXPIRED', spendable: false });
  });
});

describe('plan due date', () => {
  const quarterly = async () => {
    const plan = await ctx.prisma.membershipPlan.create({ data: { name: 'Quarterly Plan', priceInr: 7500, durationMonths: 3, registrationFeeInr: 1000, paidWeeks: 12, extraWeeks: 1 } });
    await ctx.prisma.enrolment.updateMany({ where: { childId: aarav }, data: { planId: plan.id } });
    return plan.id;
  };
  const current = async () => (await api('GET', `/kids/${aarav}`, await as('ADMIN'))).json().enrolments[0];

  it('is the last class, or the last make-up day while a class can still be made up; a holiday moves both', async () => {
    await quarterly();
    expect(await current()).toMatchObject({ endDate: '2027-03-01', dueDate: '2027-03-01', classesEnd: '2027-03-01' });
    await mark(sessionOn(sessionsA, '2026-12-01'), aarav, 'ABSENT');
    expect(await current()).toMatchObject({ dueDate: '2027-03-08', classesEnd: '2027-03-01' });
    expect((await api('POST', '/holidays', await as('ADMIN'), { scope: 'GLOBAL', dateFrom: '2026-12-10', dateTo: '2026-12-10', reason: 'PUBLIC' })).statusCode).toBe(201);
    const e = await current();
    expect(e.endDate).not.toBe('2027-03-01');
    expect(new Date(e.dueDate).getTime() - new Date(e.endDate).getTime()).toBe(7 * 86_400_000);
    expect((await credits())[0].expiresOn).toBe(e.dueDate);
  });

  it('a renewal that has not started can be withdrawn, and the plan before it renewed again', async () => {
    const planId = await quarterly();
    const first = await ctx.prisma.enrolment.findFirstOrThrow({ where: { childId: aarav } });
    const next = await ctx.prisma.enrolment.create({ data: {
      childId: aarav, batchId: batchA, programId, planId, renewalOfId: first.id, termNo: 2, startDate: new Date('2027-03-02'), firstSessionDate: new Date('2027-03-02'), baseEndDate: new Date('2027-05-27'), endDate: new Date('2027-05-27'), sessionsTotal: 24, activatedBy: first.activatedBy,
    } });
    const res = await api('POST', `/enrolments/${next.id}/withdraw`, await as('ADMIN'), { confirm: true, reason: 'Payment voided', effectiveDate: '2026-12-01', version: next.version });
    expect(res.statusCode).toBe(200);
    expect(await ctx.prisma.enrolment.findUniqueOrThrow({ where: { id: next.id } })).toMatchObject({ status: 'WITHDRAWN', renewalOfId: null });
  });
});

describe('withdrawing a plan', () => {
  it('cancels the compensation class booked for later and closes the credit', async () => {
    await mark(sessionOn(sessionsA, '2026-12-01'), aarav, 'ABSENT');
    const [target] = (await api('GET', `/compensations/eligible-sessions?childId=${aarav}`, await as('ADMIN'))).json().sessions;
    const booked = await api('POST', '/compensations', await as('ADMIN'), { childId: aarav, sessionId: target.sessionId });
    expect(booked.statusCode, booked.body).toBe(201);
    const enrolment = await ctx.prisma.enrolment.findFirstOrThrow({ where: { childId: aarav } });
    const res = await api('POST', `/enrolments/${enrolment.id}/withdraw`, await as('ADMIN'), { confirm: true, reason: 'Moved away', effectiveDate: '2026-12-02', version: enrolment.version });
    expect(res.statusCode, res.body).toBe(200);
    expect(await ctx.prisma.compensationBooking.findFirstOrThrow({ where: { childId: aarav } })).toMatchObject({ status: 'CANCELLED', cancelReason: 'Plan withdrawn' });
    expect(await ctx.prisma.compensationCredit.findFirstOrThrow({ where: { childId: aarav } })).toMatchObject({ status: 'EXPIRED' });
  });
});

describe('make-up booking (CP-02..CP-06)', () => {
  beforeEach(async () => {
    await mark(sessionOn(sessionsA, '2026-12-01'), aarav, 'ABSENT');
  });

  it('lists eligible sessions: 24 h ahead, other centres included, own class excluded', async () => {
    const res = await api('GET', `/compensations/eligible-sessions?childId=${aarav}`, await as('ADMIN'));
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body.balance).toBe(1);
    const dates = body.sessions.map((s: { batch: { name: string }; sessionDate: string }) => `${s.batch.name}@${s.sessionDate}`);
    expect(dates).toContain('Movers Anna@2026-12-02'); // Wednesday 17:00 is 31 hours away
    expect(dates).not.toContain('Movers KK@2026-12-03'); // his own class
    expect(dates).not.toContain('Movers KK@2026-12-01'); // already started
  });

  it('centre summary: counts only, for the Admin and the Super Coach (Inspect Operations)', async () => {
    const centerA = (await ctx.prisma.batch.findUniqueOrThrow({ where: { id: batchA } })).centerId;
    const summary = async (centerId: string, role: RoleName = 'SUPER_COACH') => api('GET', `/compensations/summary?centerId=${centerId}`, await as(role));
    expect((await summary(centerA)).json()).toEqual({ pendingAllocations: 1, availableSlots: 0, scheduled: 0, completed: 0 });
    const target = sessionOn(sessionsB, '2026-12-02');
    await assign(aarav, target);
    expect((await summary(centerA)).json().pendingAllocations).toBe(0);
    expect((await summary(centerB, 'ADMIN')).json()).toEqual({ pendingAllocations: 0, availableSlots: 0, scheduled: 1, completed: 0 });
    await mark(target, aarav, 'PRESENT');
    expect((await summary(centerB)).json()).toMatchObject({ scheduled: 0, completed: 1 });
    for (const role of ['COACH', 'PARENT'] as const) expect((await summary(centerA, role)).statusCode, role).toBe(403);
    expect((await api('GET', '/compensation-credits', await as('SUPER_COACH'))).statusCode).toBe(200); // the Super Coach books too
  });

  it('books a make-up: the credit is used and the kid joins that roster as COMPENSATION', async () => {
    const target = sessionOn(sessionsB, '2026-12-02');
    const res = await assign(aarav, target);
    expect(res.statusCode, res.body).toBe(201);
    expect((await credits())[0].status).toBe('USED');
    const roster = (await api('GET', `/sessions/${target}/roster`, await as('ADMIN'))).json();
    expect(roster.rows).toHaveLength(1);
    expect(roster.rows[0]).toMatchObject({ name: 'Aarav', kind: 'COMPENSATION', status: 'UNMARKED' });
    expect((await api('GET', '/compensations', await as('ADMIN'))).json().items[0]).toMatchObject({ status: 'CONFIRMED', child: { code: 'LS-2026-0001' } });
  });

  it('attending the make-up moves the booking to ATTENDED; a miss does not earn another credit', async () => {
    const target = sessionOn(sessionsB, '2026-12-02');
    await assign(aarav, target);
    await mark(target, aarav, 'PRESENT');
    expect((await ctx.prisma.compensationBooking.findFirstOrThrow()).status).toBe('ATTENDED');
    await mark(target, aarav, 'ABSENT', 'Did not stay');
    expect((await ctx.prisma.compensationBooking.findFirstOrThrow()).status).toBe('MISSED');
    expect(await ctx.prisma.compensationCredit.count()).toBe(1);
  });

  it('CP-03 a session less than 24 hours away is refused', async () => {
    const soon = await makeBatch('Tonight', centerB, [2], 10); // Tuesday 17:00, 7 hours away
    const res = await assign(aarav, sessionOn(soon.items, '2026-12-01'));
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('TOO_SOON');
  });

  it('CP-04 a program for another age is refused', async () => {
    const older = (await ctx.prisma.program.create({ data: { name: 'Juniors', family: 'MULTI_SPORTS', minAgeMonths: 84, maxAgeMonths: 120, defaultSessionsTotal: 24 } })).id;
    const batch = await makeBatch('Juniors Anna', centerB, [3], 10, older);
    const res = await assign(aarav, sessionOn(batch.items, '2026-12-02'));
    expect(res.json().code).toBe('AGE_BAND_MISMATCH');
  });

  it('CP-05 a full session is refused; the own class and a double booking too', async () => {
    const tiny = await makeBatch('Tiny', centerB, [3], 1);
    await kid('LS-2026-0002', 'Diya', tiny.id);
    expect((await assign(aarav, sessionOn(tiny.items, '2026-12-02'))).json().code).toBe('SESSION_FULL');
    expect((await assign(aarav, sessionOn(sessionsA, '2026-12-03'))).json().code).toBe('ALREADY_ENROLLED');
    await assign(aarav, sessionOn(sessionsB, '2026-12-02'));
    expect((await assign(aarav, sessionOn(sessionsB, '2026-12-04'))).json().code).toBe('NO_CREDIT');
  });

  it('CP-02 with no credit nothing can be booked; a credit does not reach past its end date', async () => {
    await ctx.prisma.compensationCredit.updateMany({ data: { expiresOn: new Date('2026-12-01') } });
    expect((await assign(aarav, sessionOn(sessionsB, '2026-12-02'))).json().code).toBe('NO_CREDIT');
  });

  it('CP-07 cancelling a booking releases the credit; the absence cannot be undone while it is booked', async () => {
    const target = sessionOn(sessionsB, '2026-12-02');
    const id = (await assign(aarav, target)).json().id;
    const undo = await mark(sessionOn(sessionsA, '2026-12-01'), aarav, 'PRESENT', 'Marked wrong');
    expect(undo.statusCode).toBe(422);
    expect(undo.json().code).toBe('CREDIT_IN_USE');
    const cancel = await api('POST', `/compensations/${id}/cancel`, await as('ADMIN'), { reason: 'Parent cannot come' });
    expect(cancel.statusCode, cancel.body).toBe(200);
    expect((await credits())[0].status).toBe('AVAILABLE');
    expect((await api('GET', `/sessions/${target}/roster`, await as('ADMIN'))).json().rows).toHaveLength(0);
    expect((await api('POST', `/compensations/${id}/cancel`, await as('ADMIN'), { reason: 'Again' })).statusCode).toBe(409);
    expect((await assign(aarav, target)).statusCode).toBe(201); // can book it again
  });

  it('CP-11 a class at the same time as another class of the kid is refused and not offered', async () => {
    const clash = await makeBatch('Clash Anna', centerB, [4], 10); // Thursday 17:00, like his own class
    const target = sessionOn(clash.items, '2026-12-03');
    expect((await assign(aarav, target)).json().code).toBe('TIME_CLASH');
    const offered = (await api('GET', `/compensations/eligible-sessions?childId=${aarav}`, await as('ADMIN'))).json().sessions;
    expect(offered.map((s: { sessionId: string }) => s.sessionId)).not.toContain(target);
  });

  it('CP-12 moving a booking keeps the credit, frees the first class and follows the same rules', async () => {
    const move = async (id: string, sessionId: string, role: RoleName = 'ADMIN') => api('POST', `/compensations/${id}/move`, await as(role), { sessionId });
    const [first, second] = [sessionOn(sessionsB, '2026-12-02'), sessionOn(sessionsB, '2026-12-04')];
    const id = (await assign(aarav, first)).json().id;
    const offered = (await api('GET', `/compensations/eligible-sessions?childId=${aarav}&bookingId=${id}`, await as('ADMIN'))).json().sessions.map((s: { sessionId: string }) => s.sessionId);
    expect(offered).toContain(second);
    expect(offered).not.toContain(first);
    expect((await move(id, first)).json().code).toBe('ALREADY_BOOKED');
    expect((await move(id, sessionOn(sessionsA, '2026-12-03'))).json().code).toBe('ALREADY_ENROLLED');
    expect((await move(id, second, 'COACH')).statusCode).toBe(403);
    const moved = await move(id, second);
    expect(moved.statusCode, moved.body).toBe(201);
    expect((await credits())[0].status).toBe('USED');
    const rows = async (s: string) => (await api('GET', `/sessions/${s}/roster`, await as('ADMIN'))).json().rows.length;
    expect([await rows(first), await rows(second)]).toEqual([0, 1]);
    expect((await move(id, first)).statusCode).toBe(409); // the old booking is closed
  });

  it('CP-12 a booking whose class was cancelled can be moved even after its time', async () => {
    const first = sessionOn(sessionsB, '2026-12-02');
    const id = (await assign(aarav, first)).json().id;
    await ctx.prisma.session.update({ where: { id: first }, data: { status: 'CANCELLED' } });
    clock.current = new Date('2026-12-03T04:30:00Z');
    expect((await api('GET', '/compensations', await as('ADMIN'))).json().items[0].session.status).toBe('CANCELLED');
    const moved = await api('POST', `/compensations/${id}/move`, await as('ADMIN'), { sessionId: sessionOn(sessionsB, '2026-12-09') });
    expect(moved.statusCode, moved.body).toBe(201);
  });

  it('CP-14 the first class of a renewed plan can become the compensation; the plan starts one class later, and gets it back on cancel', async () => {
    // His pack ends on Thu 3 Dec; the renewed one starts on Tue 8 Dec. The absence of 1 Dec is still valid that week.
    const old = await ctx.prisma.enrolment.findFirstOrThrow({ where: { childId: aarav } });
    await ctx.prisma.enrolment.update({ where: { id: old.id }, data: { sessionsTotal: 2, baseEndDate: new Date('2026-12-03'), endDate: new Date('2026-12-03') } });
    const next = await ctx.prisma.enrolment.create({
      data: { childId: aarav, batchId: batchA, programId, renewalOfId: old.id, termNo: 2, startDate: new Date('2026-12-04'), firstSessionDate: new Date('2026-12-08'), baseEndDate: new Date('2026-12-17'), endDate: new Date('2026-12-17'), sessionsTotal: 4, activatedBy: old.activatedBy },
    });
    const dates = async () => { const e = await ctx.prisma.enrolment.findUniqueOrThrow({ where: { id: next.id } }); return [e.firstSessionDate, e.endDate].map((d) => d.toISOString().slice(0, 10)); };
    const [tue, thu] = [sessionOn(sessionsA, '2026-12-08'), sessionOn(sessionsA, '2026-12-10')];
    const offered = (await api('GET', `/compensations/eligible-sessions?childId=${aarav}`, await as('ADMIN'))).json().sessions as Array<{ sessionId: string; renewedClass: boolean }>;
    expect(offered.find((s) => s.sessionId === tue)).toMatchObject({ renewedClass: true });
    expect(offered.map((s) => s.sessionId)).not.toContain(thu);
    expect(offered.filter((s) => s.renewedClass)).toHaveLength(1);

    expect((await assign(aarav, tue)).json().code).toBe('RENEWED_CLASS'); // not without the Admin's yes
    expect((await assign(aarav, thu)).json().code).toBe('ALREADY_ENROLLED');
    const booked = await api('POST', '/compensations', await as('ADMIN'), { childId: aarav, sessionId: tue, moveRegular: true });
    expect(booked.statusCode, booked.body).toBe(201);
    expect(await dates()).toEqual(['2026-12-10', '2026-12-22']); // still 4 classes
    const roster = (await api('GET', `/sessions/${tue}/roster`, await as('ADMIN'))).json().rows;
    expect(roster).toEqual([expect.objectContaining({ kind: 'COMPENSATION' })]);

    expect((await api('POST', `/compensations/${booked.json().id}/cancel`, await as('ADMIN'), { reason: 'Parent cannot come' })).statusCode).toBe(200);
    expect(await dates()).toEqual(['2026-12-08', '2026-12-17']);
  });

  it('the credit that was picked is the one used', async () => {
    await mark(sessionOn(sessionsA, '2026-12-03'), aarav, 'ABSENT');
    const later = (await credits()).find((c: { missed: { sessionDate: string } }) => c.missed.sessionDate === '2026-12-03');
    const res = await api('POST', '/compensations', await as('ADMIN'), { childId: aarav, sessionId: sessionOn(sessionsB, '2026-12-04'), creditId: later.id });
    expect(res.statusCode, res.body).toBe(201);
    expect((await credits()).find((c: { id: string }) => c.id === later.id).status).toBe('USED');
  });

  it('the Super Coach sees the bookings of every centre; the coach does not', async () => {
    await assign(aarav, sessionOn(sessionsB, '2026-12-02'));
    const list = async (role: RoleName, centerId?: string) => api('GET', `/compensations${centerId ? `?centerId=${centerId}` : ''}`, await as(role));
    expect((await list('SUPER_COACH')).json().items[0]).toMatchObject({ child: { name: 'Aarav' }, missed: { sessionDate: '2026-12-01', batchName: 'Movers KK' }, session: { center: { name: 'Anna Nagar' }, coaches: [] } });
    const centerA = (await ctx.prisma.batch.findUniqueOrThrow({ where: { id: batchA } })).centerId;
    expect((await list('SUPER_COACH', centerA)).json().total).toBe(0);
    for (const role of ['COACH', 'PARENT'] as const) expect((await list(role)).statusCode, role).toBe(403);
  });

  it('only the Admin and the Super Coach work with compensation', async () => {
    for (const role of ['COACH', 'PARENT'] as const) {
      expect((await api('GET', '/compensation-credits', await as(role))).statusCode, role).toBe(403);
    }
    expect((await api('POST', '/compensations', await as('COACH'), { childId: aarav, sessionId: sessionOn(sessionsB, '2026-12-02') })).statusCode).toBe(403);
  });
});

describe('make-up slots (CP-08..CP-10)', () => {
  const centre = async () => (await ctx.prisma.center.findFirstOrThrow({ where: { name: 'KK Nagar' } })).id;
  const slotBody = async (over: object = {}) => ({ centerId: await centre(), programId, batchLabel: 'Make-up A', date: '2026-12-12', startTime: '08:00', endTime: '09:00', capacity: 1, ...over });
  const create = async (over: object = {}) => api('POST', '/compensation-slots', await as('ADMIN'), await slotBody(over));
  const place = async (slotId: string, childId: string) => api('POST', `/compensation-slots/${slotId}/allocate`, await as('ADMIN'), { childId });

  it('CP-08 a slot must be in the future and end after it starts', async () => {
    expect((await create({ date: '2026-11-01' })).json().code).toBe('SLOT_IN_PAST');
    expect((await create({ endTime: '07:00' })).json().code).toBe('INVALID_TIME');
    expect((await create()).statusCode).toBe(201);
  });

  it('CP-09 placing a kid spends the credit; CP-10 cancelling the slot returns it', async () => {
    const slotId = (await create()).json().id as string;
    expect((await place(slotId, aarav)).json().code).toBe('NO_CREDIT');
    expect((await api('GET', `/compensations/summary?centerId=${await centre()}`, await as('SUPER_COACH'))).json().availableSlots).toBe(1);
    await mark(sessionOn(sessionsA, '2026-12-01'), aarav, 'ABSENT');
    const placed = await place(slotId, aarav);
    expect(placed.statusCode, placed.body).toBe(201);
    // A full slot is no longer "available"; the placement counts as scheduled.
    expect((await api('GET', `/compensations/summary?centerId=${await centre()}`, await as('SUPER_COACH'))).json()).toMatchObject({ availableSlots: 0, scheduled: 1 });
    expect((await credits())[0]).toMatchObject({ status: 'USED' });
    expect((await place(slotId, aarav)).json().code).toBe('ALREADY_BOOKED');
    const diya = await kid('LS-2026-0009', 'Diya', batchA);
    expect((await place(slotId, diya)).json().code).toBe('SESSION_FULL');
    const list = (await api('GET', '/compensation-slots', await as('ADMIN'))).json().items;
    expect(list[0].children).toMatchObject([{ name: 'Aarav', missedDate: '2026-12-01' }]);
    const cancelled = await api('POST', `/compensation-slots/${slotId}/cancel`, await as('ADMIN'), { confirm: true, reason: 'Ground closed' });
    expect(cancelled.json(), cancelled.body).toEqual({ released: 1 });
    expect((await credits())[0]).toMatchObject({ status: 'AVAILABLE' });
    expect(await ctx.prisma.auditLog.count({ where: { action: 'compensation.slot_cancel' } })).toBe(1);
  });

  it('only the Admin works with slots', async () => {
    for (const role of ['COACH', 'SUPER_COACH', 'PARENT'] as const) {
      expect((await api('GET', '/compensation-slots', await as(role))).statusCode, role).toBe(403);
      expect((await api('POST', '/compensation-slots', await as(role), await slotBody())).statusCode, role).toBe(403);
    }
    expect((await api('GET', '/compensation-slots', {})).statusCode).toBe(401);
  });
});

describe('F-08 the compensation lists come in pages', () => {
  it('gives the total with each page and refuses an oversized page', async () => {
    const admin = await as('ADMIN');
    for (const url of ['/compensation-credits', '/compensations']) {
      const res = await api('GET', `${url}?page=2&limit=1`, admin);
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json()).toMatchObject({ page: 2, limit: 1, total: expect.any(Number) });
      expect((await api('GET', `${url}?limit=501`, admin)).statusCode).toBe(400);
    }
  });
});
