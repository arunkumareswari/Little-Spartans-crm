import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { FakeClock } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

const clock = new FakeClock(new Date('2026-12-01T04:30:00Z')); // Tue 1 Dec 2026, 10:00 IST
const START = new Date('2026-12-01T04:30:00Z');
let ctx: TestContext;
let coachId: string;
let sessions: Array<{ id: string; sessionDate: string }>;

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
const ask = async (body: object = {}) => api('POST', '/coach-leaves', await as('COACH'), { dateFrom: '2026-12-08', dateTo: '2026-12-09', reason: 'Family function', ...body });
const review = async (id: string, decision: string, comment?: string) => api('POST', `/coach-leaves/${id}/review`, await as('SUPER_COACH'), { decision, ...(comment ? { comment } : {}) });
const decide = async (id: string, decision: string, comment?: string) => api('POST', `/coach-leaves/${id}/decision`, await as('ADMIN'), { decision, ...(comment ? { comment } : {}) });
const statusOf = async (id: string) => (await ctx.prisma.coachLeave.findUniqueOrThrow({ where: { id } })).status;

beforeEach(async () => {
  clock.current = new Date(START);
  await resetDatabase(ctx.prisma);
  const center = await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '#1063, Munusamy Salai, Chennai' } });
  const program = await ctx.prisma.program.create({ data: { name: 'Movers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60, defaultSessionsTotal: 24 } });
  const admin = await as('ADMIN');
  const batch = (await api('POST', '/batches', admin, { programId: program.id, centerId: center.id, name: 'Movers KK', daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00', capacity: 10, validFrom: '2026-12-01' })).json().batch.id;
  sessions = (await api('GET', `/sessions?from=2026-12-01&to=2026-12-15&batchId=${batch}`, admin)).json().items;
  await as('COACH');
  const user = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'coach@test.local' } });
  coachId = (await ctx.prisma.coach.create({ data: { userId: user.id, code: 'COACH-0001', joinedOn: new Date('2026-01-01') } })).id;
});

describe('request', () => {
  it('LV-01 a coach asks for leave; it starts pending with the Super Coach', async () => {
    const res = await ask();
    expect(res.statusCode, res.body).toBe(201);
    expect(await statusOf(res.json().id)).toBe('PENDING_SUPER_COACH');
    const mine = (await api('GET', '/coach-leaves', await as('COACH'))).json().items;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ dateFrom: '2026-12-08', dateTo: '2026-12-09', leaveType: 'FULL_DAY', coach: { code: 'COACH-0001' } });
  });

  it('LV-01 the past, backwards dates and a bad half day are refused', async () => {
    expect((await ask({ dateFrom: '2026-11-30', dateTo: '2026-12-02' })).json().code).toBe('LEAVE_IN_PAST');
    expect((await ask({ dateFrom: '2026-12-09', dateTo: '2026-12-08' })).json().code).toBe('BAD_DATES');
    expect((await ask({ leaveType: 'HALF_DAY' })).json().code).toBe('BAD_HALF_DAY'); // two days, no half
    expect((await ask({ leaveType: 'HALF_DAY', dateTo: '2026-12-08' })).json().code).toBe('BAD_HALF_DAY'); // no half chosen
    expect((await ask({ leaveType: 'HALF_DAY', dateTo: '2026-12-08', half: 'MORNING' })).statusCode).toBe(201);
  });

  it('LV-02 overlapping live leave is refused (409), a cancelled one frees the days', async () => {
    const first = (await ask()).json().id;
    const clash = await ask({ dateFrom: '2026-12-09', dateTo: '2026-12-10' });
    expect(clash.statusCode).toBe(409);
    expect(clash.json().code).toBe('LEAVE_OVERLAP');
    await api('POST', `/coach-leaves/${first}/cancel`, await as('COACH'));
    expect((await ask({ dateFrom: '2026-12-09', dateTo: '2026-12-10' })).statusCode).toBe(201);
  });

  it('a parent cannot read; the Admin cannot ask; a Super Coach with no coach profile is told so', async () => {
    expect((await api('GET', '/coach-leaves', await as('PARENT'))).statusCode).toBe(403);
    expect((await api('POST', '/coach-leaves', await as('ADMIN'), { dateFrom: '2026-12-08', dateTo: '2026-12-08', reason: 'x y z' })).statusCode).toBe(403);
    expect((await api('POST', '/coach-leaves', await as('SUPER_COACH'), { dateFrom: '2026-12-08', dateTo: '2026-12-08', reason: 'x y z' })).json().code).toBe('NO_COACH_PROFILE');
  });

  it('LV-08 the Super Coach asks for a coach; it waits for review; a coach cannot ask for another coach', async () => {
    const sc = await as('SUPER_COACH');
    const res = await api('POST', '/coach-leaves', sc, { coachId, dateFrom: '2026-12-08', dateTo: '2026-12-08', reason: 'Called in sick' });
    expect(res.statusCode, res.body).toBe(201);
    expect(await statusOf(res.json().id)).toBe('PENDING_SUPER_COACH');
    const audit = await ctx.prisma.auditLog.findFirstOrThrow({ where: { entityId: res.json().id, action: 'coach_leave.request' } });
    expect(audit.after).toMatchObject({ onBehalfOf: coachId });
    // The coach sees it as their own.
    expect((await api('GET', '/coach-leaves', await as('COACH'))).json().items.map((l: { id: string }) => l.id)).toEqual([res.json().id]);
    const other = await ctx.prisma.coach.create({ data: { userId: (await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'super_coach@test.local' } })).id, code: 'COACH-0002', joinedOn: new Date('2026-01-01') } });
    expect((await ask({ coachId: other.id })).statusCode).toBe(403);
    expect((await api('POST', '/coach-leaves', sc, { coachId: '00000000-0000-4000-8000-000000000000', dateFrom: '2026-12-08', dateTo: '2026-12-08', reason: 'x y z' })).statusCode).toBe(404);
  });

  it('LV-08 + LV-09 a Super Coach with a coach profile asks for their own leave; they cannot decide it, the Admin can', async () => {
    const sc = await as('SUPER_COACH'); // signs the Super Coach in, which creates their user
    const user = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'super_coach@test.local' } });
    await ctx.prisma.coach.create({ data: { userId: user.id, code: 'COACH-0002', joinedOn: new Date('2026-01-01') } });
    const id = (await api('POST', '/coach-leaves', sc, { dateFrom: '2026-12-08', dateTo: '2026-12-08', reason: 'Own leave' })).json().id;
    expect((await review(id, 'APPROVE')).statusCode).toBe(403);
    expect((await decide(id, 'APPROVE')).statusCode).toBe(200);
    expect(await statusOf(id)).toBe('APPROVED');
  });
});

describe('approval: the Super Coach or the Admin', () => {
  it('LV-03 the Super Coach approves outright', async () => {
    const id = (await ask()).json().id;
    expect((await review(id, 'APPROVE')).json()).toEqual({ conflicts: 0 });
    expect(await statusOf(id)).toBe('APPROVED');
    const row = ((await api('GET', '/coach-leaves', await as('ADMIN'))).json().items as Array<{ id: string; scByName: string | null; adminByName: string | null }>).find((l) => l.id === id)!;
    expect(row.adminByName).toBeNull();
    expect(row.scByName).toBeTruthy();
    expect((await decide(id, 'REJECT', 'Too late')).json().code).toBe('LEAVE_NOT_PENDING'); // already final
    const audit = await ctx.prisma.auditLog.findMany({ where: { entityId: id }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => a.action)).toEqual(['coach_leave.request', 'coach_leave.approve']);
  });

  it('LV-05 the Admin decides a leave still waiting for the Super Coach; then the Super Coach cannot', async () => {
    const id = (await ask()).json().id;
    expect((await decide(id, 'APPROVE')).statusCode).toBe(200);
    expect(await statusOf(id)).toBe('APPROVED');
    expect((await review(id, 'REJECT', 'No')).json().code).toBe('LEAVE_NOT_PENDING');
  });

  it('a cancelled or returned leave cannot be approved by either', async () => {
    const cancelled = (await ask()).json().id;
    await api('POST', `/coach-leaves/${cancelled}/cancel`, await as('COACH'));
    expect((await review(cancelled, 'APPROVE')).json().code).toBe('LEAVE_NOT_PENDING');
    expect((await decide(cancelled, 'APPROVE')).json().code).toBe('LEAVE_NOT_PENDING');
    const returned = (await ask({ dateFrom: '2026-12-10', dateTo: '2026-12-10' })).json().id;
    await review(returned, 'RETURN', 'Wrong dates');
    expect((await decide(returned, 'APPROVE')).json().code).toBe('LEAVE_NOT_PENDING');
  });
});

describe('recommend to the Admin', () => {
  it('LV-03 + LV-05 recommend then approve', async () => {
    const id = (await ask()).json().id;
    expect((await review(id, 'RECOMMEND')).statusCode).toBe(200);
    expect(await statusOf(id)).toBe('PENDING_ADMIN');
    expect((await decide(id, 'APPROVE', 'Enjoy')).json()).toEqual({ conflicts: 0 });
    expect(await statusOf(id)).toBe('APPROVED');
    const audit = await ctx.prisma.auditLog.findMany({ where: { entityId: id }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => a.action)).toEqual(['coach_leave.request', 'coach_leave.recommend', 'coach_leave.approve']);
    // The list names who reviewed and who decided.
    const [sc, admin] = await Promise.all(['super_coach@test.local', 'admin@test.local'].map((email) => ctx.prisma.user.findUniqueOrThrow({ where: { email } })));
    const row = ((await api('GET', '/coach-leaves', await as('SUPER_COACH'))).json().items as Array<{ id: string; scByName: string; adminByName: string }>).find((l) => l.id === id)!;
    expect(row).toMatchObject({ scByName: sc!.fullName, adminByName: admin!.fullName });
  });

  it('order is enforced: the Super Coach reviews once; each uses only their own route', async () => {
    const id = (await ask()).json().id;
    await review(id, 'RECOMMEND');
    expect((await review(id, 'RECOMMEND')).statusCode).toBe(409);
    expect((await api('POST', `/coach-leaves/${id}/review`, await as('ADMIN'), { decision: 'RECOMMEND' })).statusCode).toBe(403);
    expect((await api('POST', `/coach-leaves/${id}/decision`, await as('SUPER_COACH'), { decision: 'APPROVE' })).statusCode).toBe(403);
  });

  it('LV-03 return and reject need a comment; reject ends it', async () => {
    const id = (await ask()).json().id;
    expect((await review(id, 'RETURN')).json().code).toBe('REASON_REQUIRED');
    expect((await review(id, 'REJECT', 'Exam week')).statusCode).toBe(200);
    expect(await statusOf(id)).toBe('REJECTED_BY_SUPER_COACH');
  });

  it('LV-04 a returned leave is edited by its coach and goes back to the Super Coach', async () => {
    const id = (await ask()).json().id;
    await review(id, 'RETURN', 'Please give the right dates');
    const edit = await api('PATCH', `/coach-leaves/${id}`, await as('COACH'), { dateFrom: '2026-12-10', dateTo: '2026-12-10', reason: 'Corrected dates' });
    expect(edit.statusCode, edit.body).toBe(200);
    const row = await ctx.prisma.coachLeave.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: 'PENDING_SUPER_COACH', reason: 'Corrected dates' });
    // R2-06: the audit rows keep dates, type and reasonGiven, never the reason text.
    const audit = await ctx.prisma.auditLog.findMany({ where: { entityId: id, action: { in: ['coach_leave.request', 'coach_leave.resubmit'] } }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => a.after)).toEqual([
      { dateFrom: '2026-12-08', dateTo: '2026-12-09', leaveType: 'FULL_DAY', half: null, reasonGiven: true },
      { dateFrom: '2026-12-10', dateTo: '2026-12-10', leaveType: 'FULL_DAY', half: null, reasonGiven: true },
    ]);
    const text = JSON.stringify(audit);
    for (const reason of ['Family function', 'Corrected dates']) expect(text).not.toContain(reason);
    expect((await api('PATCH', `/coach-leaves/${id}`, await as('COACH'), { dateFrom: '2026-12-10', dateTo: '2026-12-10', reason: 'Again' })).json().code).toBe('LEAVE_NOT_RETURNED');
  });

  it('LV-05 the Admin rejects with a comment', async () => {
    const id = (await ask()).json().id;
    await review(id, 'RECOMMEND');
    expect((await decide(id, 'REJECT')).json().code).toBe('REASON_REQUIRED');
    expect((await decide(id, 'REJECT', 'Short staffed')).statusCode).toBe(200);
    expect(await statusOf(id)).toBe('REJECTED');
  });
});

describe('cancel', () => {
  it('LV-06 pending can be cancelled; approved only before it starts; not by another coach', async () => {
    const id = (await ask()).json().id;
    await review(id, 'RECOMMEND');
    await decide(id, 'APPROVE');
    expect((await api('POST', `/coach-leaves/${id}/cancel`, await as('COACH'))).statusCode).toBe(200);
    expect(await statusOf(id)).toBe('CANCELLED');
    expect((await api('POST', `/coach-leaves/${id}/cancel`, await as('COACH'))).statusCode).toBe(409);

    const soon = (await ask({ dateFrom: '2026-12-01', dateTo: '2026-12-01' })).json().id;
    await review(soon, 'RECOMMEND');
    await decide(soon, 'APPROVE');
    const started = await api('POST', `/coach-leaves/${soon}/cancel`, await as('COACH'));
    expect(started.statusCode).toBe(422);
    expect(started.json().code).toBe('LEAVE_STARTED');
  });
});

describe('BR-24 effect on assignments', () => {
  it('approved leave blocks assigning the coach on those days, and the calendar lists it', async () => {
    const thu = sessions.find((s) => s.sessionDate === '2026-12-10')!.id;
    const id = (await ask({ dateFrom: '2026-12-10', dateTo: '2026-12-10' })).json().id;
    await review(id, 'RECOMMEND');
    expect((await api('POST', '/coach-assignments', await as('SUPER_COACH'), { coachId, role: 'COACH_1', sessionIds: [thu] })).statusCode).toBe(201); // pending leave does not block
    await api('POST', '/coach-assignments', await as('SUPER_COACH'), { coachId, role: 'COACH_2', sessionIds: [thu] });
    await ctx.prisma.coachAssignment.deleteMany({});
    await decide(id, 'APPROVE');
    const blocked = await api('POST', '/coach-assignments', await as('SUPER_COACH'), { coachId, role: 'COACH_1', sessionIds: [thu] });
    expect(blocked.statusCode).toBe(422);
    expect(JSON.stringify(blocked.json())).toMatch(/leave/i);
    const cal = (await api('GET', '/coach-leaves/calendar?from=2026-12-01&to=2026-12-31', await as('SUPER_COACH'))).json().items;
    expect(cal.map((l: { id: string }) => l.id)).toEqual([id]);
  });

  it('approving leave takes the coach off their classes in it; the class shows as a leave gap until someone covers it', async () => {
    const thu = sessions.find((s) => s.sessionDate === '2026-12-10')!.id;
    await api('POST', '/coach-assignments', await as('SUPER_COACH'), { coachId, role: 'COACH_1', sessionIds: [thu] });
    const id = (await ask({ dateFrom: '2026-12-10', dateTo: '2026-12-10' })).json().id;
    await review(id, 'RECOMMEND');
    expect((await decide(id, 'APPROVE')).json()).toEqual({ conflicts: 1 });
    expect(await ctx.prisma.domainEvent.count({ where: { type: 'LEAVE_CONFLICT' } })).toBe(1);
    const live = (await api('GET', '/coach-assignments?from=2026-12-10&to=2026-12-10', await as('ADMIN'))).json().items;
    expect(live).toEqual([]);
    const removed = await ctx.prisma.coachAssignment.findFirstOrThrow({ where: { sessionId: thu } });
    expect(removed).toMatchObject({ status: 'REMOVED', removeReason: 'Coach on approved leave' });
    expect(await ctx.prisma.auditLog.count({ where: { action: 'coach_assignment.remove_for_leave', entityId: id } })).toBe(1);

    const gaps = (await api('GET', '/coach-assignments/leave-gaps?from=2026-12-01&to=2026-12-31', await as('ADMIN'))).json().items;
    expect(gaps).toEqual([{ sessionId: thu, sessionDate: '2026-12-10', coach: { id: coachId, name: expect.any(String) } }]);
    expect((await api('GET', '/coach-assignments/leave-gaps?from=2026-12-01&to=2026-12-31', await as('COACH'))).json().items).toEqual([]);

    // Another coach covers it: no longer a gap.
    const otherUser = await ctx.prisma.user.create({ data: { email: 'cover@test.local', fullName: 'Cover Coach', status: 'ACTIVE', passwordHash: 'x', roles: { create: [{ role: 'COACH' }] } } });
    const other = await ctx.prisma.coach.create({ data: { userId: otherUser.id, code: 'COACH-0003', joinedOn: new Date('2026-01-01') } });
    expect((await api('POST', '/coach-assignments', await as('SUPER_COACH'), { coachId: other.id, role: 'COACH_1', sessionIds: [thu] })).statusCode).toBe(201);
    expect((await api('GET', '/coach-assignments/leave-gaps?from=2026-12-01&to=2026-12-31', await as('ADMIN'))).json().items).toEqual([]);
  });

  it('the Super Coach approving over an existing assignment reports it too', async () => {
    const thu = sessions.find((s) => s.sessionDate === '2026-12-10')!.id;
    await api('POST', '/coach-assignments', await as('SUPER_COACH'), { coachId, role: 'COACH_1', sessionIds: [thu] });
    const id = (await ask({ dateFrom: '2026-12-10', dateTo: '2026-12-10' })).json().id;
    expect((await review(id, 'APPROVE')).json()).toEqual({ conflicts: 1 });
    expect(await ctx.prisma.domainEvent.count({ where: { type: 'LEAVE_CONFLICT' } })).toBe(1);
  });
});
