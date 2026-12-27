import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { PrismaUnitOfWork } from '../src/db/unit-of-work.js';
import { SessionGenerator } from '../src/modules/scheduling/session-generator.js';
import { FakeClock } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

// "Now" is Tue 1 Dec 2026, 10:00 IST: the reference point of the plan's acceptance scenarios (§10).
const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
let ctx: TestContext;
let kkNagar: string;
let kilpauk: string;
let movers: string;
const cookies = new Map<RoleName, string>();

beforeAll(async () => {
  ctx = await createTestContext({}, { clock });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  cookies.clear();
  kkNagar = (await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '#1063, Munusamy Salai, Chennai' } })).id;
  kilpauk = (await ctx.prisma.center.create({ data: { name: 'Kilpauk', address: 'Kilpauk Garden Road, Chennai' } })).id;
  movers = (await ctx.prisma.program.create({ data: { name: 'Multi-Sports Movers', family: 'MULTI_SPORTS', minAgeMonths: 30, maxAgeMonths: 42 } })).id;
});

async function call(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, role: RoleName | null, payload?: unknown) {
  let cookie: string | undefined;
  if (role) {
    if (!cookies.has(role)) cookies.set(role, await loginAs(ctx, role));
    cookie = cookies.get(role);
  }
  return ctx.app.inject({
    method, url: `/api/v1${url}`, payload: payload as object | undefined,
    headers: { ...(cookie ? { cookie } : {}), origin: WEB_ORIGIN },
  });
}
const CONFIRM = { confirm: true, reason: 'Timetable changed' };
const newBatch = (over: Record<string, unknown> = {}) => ({
  programId: movers, centerId: kkNagar, daysOfWeek: [4, 2], startTime: '16:00', endTime: '17:00', capacity: 12, validFrom: '2026-12-01', ...over,
});
async function createBatch(over: Record<string, unknown> = {}): Promise<string> {
  const res = await call('POST', '/batches', 'ADMIN', newBatch(over));
  expect(res.statusCode).toBe(201);
  return res.json().batch.id;
}
async function sessionsOn(from: string, to: string, extra = '') {
  const res = await call('GET', `/sessions?from=${from}&to=${to}${extra}`, 'ADMIN');
  expect(res.statusCode).toBe(200);
  return res.json().items as { id: string; sessionDate: string; status: string; startAt: string; endAt: string; origin: string; holiday: { reason: string } | null; compCreditGranted: boolean }[];
}
const on = async (date: string) => (await sessionsOn(date, date))[0]!;

describe('RBAC matrix (plan §6)', () => {
  it.each<[string, string, RoleName | null, number]>([
    ['GET /batches', 'GET', 'ADMIN', 200], ['GET /batches', 'GET', 'SUPER_COACH', 200], ['GET /batches', 'GET', 'COACH', 403], ['GET /batches', 'GET', 'PARENT', 403], ['GET /batches', 'GET', null, 401],
    ['GET /sessions', 'GET', 'ADMIN', 200], ['GET /sessions', 'GET', 'SUPER_COACH', 200], ['GET /sessions', 'GET', 'COACH', 403], ['GET /sessions', 'GET', null, 401],
    ['GET /holidays', 'GET', 'ADMIN', 200], ['GET /holidays', 'GET', 'COACH', 200], ['GET /holidays', 'GET', 'PARENT', 200], ['GET /holidays', 'GET', null, 401],
  ])('%s [%s] as %s → %i', async (label, method, role, expected) => {
    const url = label.split(' ')[1]! + (label.includes('sessions') || label.includes('holidays') ? '?from=2026-12-01&to=2026-12-31' : '');
    expect((await call(method as 'GET', url, role)).statusCode).toBe(expected);
  });

  it('only admins can create, edit or close batches', async () => {
    for (const role of ['SUPER_COACH', 'COACH', 'PARENT'] as const) {
      expect((await call('POST', '/batches', role, newBatch())).statusCode).toBe(403);
    }
    const id = await createBatch();
    expect((await call('PATCH', `/batches/${id}`, 'SUPER_COACH', { ...CONFIRM, capacity: 5 })).statusCode).toBe(403);
    expect((await call('POST', `/batches/${id}/close`, 'SUPER_COACH', CONFIRM)).statusCode).toBe(403);
    expect((await call('POST', '/batches', null, newBatch())).statusCode).toBe(401);
  });

  it('only admins can declare or remove holidays and cancel or move sessions', async () => {
    await createBatch();
    const holiday = { scope: 'GLOBAL', dateFrom: '2026-12-23', dateTo: '2026-12-24', reason: 'PUBLIC' };
    for (const role of ['SUPER_COACH', 'COACH']) expect((await call('POST', '/holidays', role as RoleName, holiday)).statusCode).toBe(403);
    const session = await on('2026-12-08');
    expect((await call('POST', `/sessions/${session.id}/cancel`, 'SUPER_COACH', CONFIRM)).statusCode).toBe(403);
    expect((await call('POST', `/sessions/${session.id}/reschedule`, 'COACH', { ...CONFIRM, date: '2026-12-12', startTime: '10:00' })).statusCode).toBe(403);
    const declared = await call('POST', '/holidays', 'ADMIN', holiday);
    expect((await call('DELETE', `/holidays/${declared.json().holiday.id}`, 'SUPER_COACH', CONFIRM)).statusCode).toBe(403);
  });
});

describe('batches and generated sessions', () => {
  it('A1: creates 17 Tue/Thu sessions up to the 56-day horizon', async () => {
    const res = await call('POST', '/batches', 'ADMIN', newBatch());
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ generatedSessions: 17, batch: { name: 'Multi-Sports Movers · Tue/Thu 16:00', daysOfWeek: [2, 4], generatedThrough: '2027-01-26', upcomingSessions: 17, center: { name: 'KK Nagar' } } });
    const items = await sessionsOn('2026-12-01', '2027-01-31');
    expect(items).toHaveLength(17);
    expect(items[0]).toMatchObject({ sessionDate: '2026-12-01', status: 'SCHEDULED', startAt: '2026-12-01T10:30:00.000Z' });
  });

  it('validation errors come back as field errors (400); unknown program/centre as 400', async () => {
    const bad = await call('POST', '/batches', 'ADMIN', newBatch({ daysOfWeek: [], endTime: '16:10', capacity: 99 }));
    expect(bad.statusCode).toBe(400);
    expect(bad.json().errors).toEqual(expect.arrayContaining([expect.objectContaining({ path: 'daysOfWeek' }), expect.objectContaining({ path: 'endTime' }), expect.objectContaining({ path: 'capacity' })]));
    const malformed = await call('POST', '/batches', 'ADMIN', newBatch({ startTime: '4pm' }));
    expect(malformed.statusCode).toBe(400);
    const unknown = await call('POST', '/batches', 'ADMIN', newBatch({ centerId: '0190a1b2-0000-7000-8000-000000000000' }));
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json().errors).toEqual([expect.objectContaining({ path: 'centerId' })]);
  });

  it('duplicate names at the same centre → 409', async () => {
    await createBatch({ name: 'Saturday Stars' });
    expect((await call('POST', '/batches', 'ADMIN', newBatch({ name: 'saturday stars' }))).statusCode).toBe(409);
  });

  it('list filters by centre and hides closed batches by default', async () => {
    const a = await createBatch({ name: 'KK batch' });
    await createBatch({ name: 'Kilpauk batch', centerId: kilpauk });
    expect((await call('GET', `/batches?centerId=${kkNagar}`, 'ADMIN')).json().items.map((b: { name: string }) => b.name)).toEqual(['KK batch']);
    await call('POST', `/batches/${a}/close`, 'ADMIN', CONFIRM);
    expect((await call('GET', '/batches', 'ADMIN')).json().total).toBe(1);
    expect((await call('GET', '/batches?status=CLOSED', 'ADMIN')).json().total).toBe(1);
  });

  it('A4: changing the schedule swaps future sessions, keeps today, honours a holiday and records one outbox event', async () => {
    const id = await createBatch();
    const declared = await call('POST', '/holidays', 'ADMIN', { scope: 'GLOBAL', dateFrom: '2026-12-23', dateTo: '2026-12-24', reason: 'PUBLIC', note: 'Christmas' });
    expect(declared.statusCode).toBe(201);

    const noReason = await call('PATCH', `/batches/${id}`, 'ADMIN', { daysOfWeek: [1, 3] });
    expect(noReason.statusCode).toBe(400);

    const res = await call('PATCH', `/batches/${id}`, 'ADMIN', { ...CONFIRM, daysOfWeek: [1, 3], startTime: '17:00', endTime: '18:00' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ removedSessions: 16, addedSessions: 16 });

    const all = await sessionsOn('2026-12-01', '2027-01-31');
    expect(all[0]).toMatchObject({ sessionDate: '2026-12-01', startAt: '2026-12-01T10:30:00.000Z' }); // today untouched
    expect(all.some((s) => s.sessionDate === '2026-12-24')).toBe(false);
    expect(await on('2026-12-23')).toMatchObject({ status: 'HOLIDAY', startAt: '2026-12-23T11:30:00.000Z' }); // 17:00 IST

    const events = await ctx.prisma.domainEvent.findMany({ where: { type: 'BATCH_SCHEDULE_CHANGED' } });
    expect(events).toHaveLength(1);
    expect(events[0]!.payload).toMatchObject({ batchId: id, timeChanged: true });
    const audit = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'batch.update' } });
    expect(audit.reason).toBe('Timetable changed');
  });

  it('closed batches cannot be edited (422 BATCH_CLOSED)', async () => {
    const id = await createBatch();
    expect((await call('POST', `/batches/${id}/close`, 'ADMIN', CONFIRM)).statusCode).toBe(200);
    const res = await call('PATCH', `/batches/${id}`, 'ADMIN', { ...CONFIRM, capacity: 5 });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('BATCH_CLOSED');
  });

  it('A9: a centre with an active batch cannot be deleted until the batch is closed', async () => {
    const id = await createBatch();
    const blocked = await call('DELETE', `/centers/${kkNagar}`, 'ADMIN', CONFIRM);
    expect(blocked.statusCode).toBe(422);
    expect(blocked.json().code).toBe('HAS_ACTIVE_BATCHES');
    expect((await call('DELETE', `/programs/${movers}`, 'ADMIN', CONFIRM)).json().code).toBe('HAS_ACTIVE_BATCHES');
    await call('POST', `/batches/${id}/close`, 'ADMIN', CONFIRM);
    expect((await call('DELETE', `/centers/${kkNagar}`, 'ADMIN', CONFIRM)).statusCode).toBe(204);
  });
});

describe('closing a branch (deactivate / activate)', () => {
  it('is blocked while batches are open, then hides the centre from new batches; history stays; reactivation works', async () => {
    const batchId = await createBatch();

    const blocked = await call('POST', `/centers/${kkNagar}/deactivate`, 'ADMIN', { confirm: true, reason: 'Moving out' });
    expect(blocked.statusCode).toBe(422);
    expect(blocked.json().code).toBe('HAS_ACTIVE_BATCHES');
    expect((await call('POST', `/centers/${kkNagar}/deactivate`, 'ADMIN', {})).statusCode).toBe(400); // confirm + reason are required

    await call('POST', `/batches/${batchId}/close`, 'ADMIN', CONFIRM);
    const closed = await call('POST', `/centers/${kkNagar}/deactivate`, 'ADMIN', { confirm: true, reason: 'Lease ended' });
    expect(closed.statusCode).toBe(200);
    expect(closed.json().status).toBe('INACTIVE');
    expect((await call('GET', '/centers', 'ADMIN')).json().items.find((c: { id: string }) => c.id === kkNagar).status).toBe('INACTIVE'); // still listed, with history

    const newBatch2 = await call('POST', '/batches', 'ADMIN', newBatch());
    expect(newBatch2.statusCode).toBe(400); // S-05: only active centres
    expect(newBatch2.json().errors).toEqual([expect.objectContaining({ path: 'centerId' })]);
    expect((await call('POST', `/centers/${kkNagar}/deactivate`, 'ADMIN', { confirm: true, reason: 'Again' })).statusCode).toBe(409);

    const reopened = await call('POST', `/centers/${kkNagar}/activate`, 'ADMIN', { confirm: true, reason: 'Reopened' });
    expect(reopened.json().status).toBe('ACTIVE');
    expect((await call('POST', '/batches', 'ADMIN', newBatch())).statusCode).toBe(201);

    const audit = await ctx.prisma.auditLog.findMany({ where: { action: { in: ['center.deactivate', 'center.activate'] } }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => [a.action, a.reason])).toEqual([['center.deactivate', 'Lease ended'], ['center.activate', 'Reopened']]);
  });

  it('only admins can open or close a branch, and a plain edit cannot change the status', async () => {
    for (const role of ['SUPER_COACH', 'COACH', 'PARENT'] as const) {
      expect((await call('POST', `/centers/${kilpauk}/deactivate`, role, { confirm: true, reason: 'x y z' })).statusCode).toBe(403);
    }
    expect((await call('POST', `/centers/${kilpauk}/deactivate`, null, { confirm: true, reason: 'x y z' })).statusCode).toBe(401);
    const patch = await call('PATCH', `/centers/${kilpauk}`, 'ADMIN', { status: 'INACTIVE', address: 'New address, Kilpauk' });
    expect(patch.statusCode).toBe(200);
    expect(patch.json()).toMatchObject({ status: 'ACTIVE', address: 'New address, Kilpauk' });
  });
});

describe('holidays', () => {
  it('A3 + A8: dry run reports without writing; declare marks sessions; remove restores them', async () => {
    await createBatch();
    const holiday = { scope: 'GLOBAL', dateFrom: '2026-12-23', dateTo: '2026-12-24', reason: 'PUBLIC', note: 'Christmas' };

    const dry = await call('POST', '/holidays', 'ADMIN', { ...holiday, dryRun: true });
    expect(dry.statusCode).toBe(200);
    expect(dry.json()).toEqual({ dryRun: true, affectedSessions: 1, byCenter: [{ centerId: kkNagar, centerName: 'KK Nagar', count: 1 }] });
    expect(await ctx.prisma.holiday.count()).toBe(0);
    expect(await on('2026-12-24')).toMatchObject({ status: 'SCHEDULED' });

    const declared = await call('POST', '/holidays', 'ADMIN', holiday);
    expect(declared.statusCode).toBe(201);
    expect(declared.json()).toMatchObject({ dryRun: false, affectedSessions: 1, holiday: { scope: 'GLOBAL', dateFrom: '2026-12-23', note: 'Christmas' } });
    expect(await on('2026-12-24')).toMatchObject({ status: 'HOLIDAY', holiday: { reason: 'PUBLIC' } });
    expect((await call('GET', '/holidays?from=2026-12-01&to=2026-12-31', 'PARENT')).json().items).toHaveLength(1);

    const removed = await call('DELETE', `/holidays/${declared.json().holiday.id}`, 'ADMIN', CONFIRM);
    expect(removed.statusCode).toBe(204);
    expect(await on('2026-12-24')).toMatchObject({ status: 'SCHEDULED', holiday: null });
    expect((await call('GET', '/holidays?from=2026-12-01&to=2026-12-31', 'ADMIN')).json().items).toHaveLength(0);
    expect(await ctx.prisma.domainEvent.count({ where: { type: { in: ['HOLIDAY_DECLARED', 'HOLIDAY_REMOVED'] } } })).toBe(2);
  });

  it('S-47: a holiday can hold its class on another day; not on a holiday, and only a class of those days', async () => {
    await createBatch();
    const target = (await on('2026-12-24'))!;
    const declare = (moves: object[]) => call('POST', '/holidays', 'ADMIN', { scope: 'CENTER', centerId: kkNagar, dateFrom: '2026-12-23', dateTo: '2026-12-24', reason: 'PUBLIC', note: 'Christmas', moves });
    expect((await declare([{ sessionId: target.id, date: '2026-12-23', startTime: '17:00' }])).json().code).toBe('TARGET_IS_HOLIDAY');
    expect(await ctx.prisma.holiday.count()).toBe(0); // all or nothing
    const other = (await on('2026-12-22'))!;
    expect((await declare([{ sessionId: other.id, date: '2026-12-26', startTime: '17:00' }])).statusCode).toBe(400);

    const saved = await declare([{ sessionId: target.id, date: '2026-12-26', startTime: '10:00' }]);
    expect(saved.statusCode, saved.body).toBe(201);
    expect(saved.json()).toMatchObject({ affectedSessions: 0, movedSessions: 1 });
    expect(await on('2026-12-24')).toMatchObject({ status: 'RESCHEDULED' });
    expect(await on('2026-12-26')).toMatchObject({ status: 'SCHEDULED', origin: 'RESCHEDULE' });
  });

  it('rejects past dates and mismatched scopes with field errors (400)', async () => {
    const past = await call('POST', '/holidays', 'ADMIN', { scope: 'GLOBAL', dateFrom: '2026-11-30', dateTo: '2026-12-02', reason: 'PUBLIC' });
    expect(past.statusCode).toBe(400);
    expect(past.json().errors).toEqual([expect.objectContaining({ path: 'dateFrom' })]);
    const noCentre = await call('POST', '/holidays', 'ADMIN', { scope: 'CENTER', dateFrom: '2026-12-10', dateTo: '2026-12-10', reason: 'RAIN' });
    expect(noCentre.json().errors).toEqual([expect.objectContaining({ path: 'centerId' })]);
  });

  it('the database itself refuses a holiday whose scope and target disagree', async () => {
    await expect(
      ctx.prisma.holiday.create({ data: { scope: 'GLOBAL', centerId: kkNagar, dateFrom: new Date('2026-12-10'), dateTo: new Date('2026-12-10'), reason: 'OTHER' } }),
    ).rejects.toThrow(/holidays_scope_chk/);
  });
});

describe('cancel and reschedule', () => {
  it('A5: cancel with a comp-credit flag records the event and the reason', async () => {
    await createBatch();
    const session = await on('2026-12-08');
    const res = await call('POST', `/sessions/${session.id}/cancel`, 'ADMIN', { ...CONFIRM, reason: 'Heavy rain', grantCompCredit: true });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'CANCELLED', cancelReason: 'Heavy rain', compCreditGranted: true });
    expect((await ctx.prisma.domainEvent.findFirstOrThrow({ where: { type: 'SESSION_CANCELLED' } })).payload).toMatchObject({ sessionId: session.id, compCreditGranted: true });
    const again = await call('POST', `/sessions/${session.id}/cancel`, 'ADMIN', CONFIRM);
    expect(again.statusCode).toBe(422);
    expect(again.json().code).toBe('SESSION_NOT_CANCELLABLE');
  });

  it('A6 + A7: reschedule creates a linked session; holidays block and then cover the new date', async () => {
    await createBatch();
    const thu = await on('2026-12-10');
    const moved = await call('POST', `/sessions/${thu.id}/reschedule`, 'ADMIN', { ...CONFIRM, date: '2026-12-12', startTime: '10:00' });
    expect(moved.statusCode).toBe(200);
    const { from, to } = moved.json();
    expect(from).toMatchObject({ status: 'RESCHEDULED', rescheduledTo: { id: to.id } });
    expect(to).toMatchObject({ origin: 'RESCHEDULE', sessionDate: '2026-12-12', startAt: '2026-12-12T04:30:00.000Z', endAt: '2026-12-12T05:30:00.000Z', rescheduledFrom: { id: from.id } });

    const holiday = await call('POST', '/holidays', 'ADMIN', { scope: 'GLOBAL', dateFrom: '2026-12-12', dateTo: '2026-12-12', reason: 'RAIN' });
    expect(holiday.json().affectedSessions).toBe(1);
    expect(await on('2026-12-12')).toMatchObject({ status: 'HOLIDAY', origin: 'RESCHEDULE' });

    const tue = await on('2026-12-15');
    const blocked = await call('POST', `/sessions/${tue.id}/reschedule`, 'ADMIN', { ...CONFIRM, date: '2026-12-12', startTime: '10:00' });
    expect(blocked.statusCode).toBe(422);
    expect(blocked.json().code).toBe('TARGET_IS_HOLIDAY');
  });

  it('a clash with another session of the batch is refused (422 TARGET_CLASH)', async () => {
    await createBatch();
    const thu = await on('2026-12-10');
    const res = await call('POST', `/sessions/${thu.id}/reschedule`, 'ADMIN', { ...CONFIRM, date: '2026-12-08', startTime: '16:30' });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('TARGET_CLASH');
  });

  it('impossible calendar dates are a 400, never a 500', async () => {
    for (const url of ['/sessions?from=2026-02-30&to=2026-03-05', '/holidays?from=2026-13-01&to=2026-12-31']) {
      const res = await call('GET', url, 'ADMIN');
      expect(res.statusCode).toBe(400);
      expect(res.json().code).toBe('VALIDATION_ERROR');
    }
    const batch = await call('POST', '/batches', 'ADMIN', newBatch({ validFrom: '2026-02-30' }));
    expect(batch.statusCode).toBe(400);
  });

  it('sessions listing needs a range of at most 62 days', async () => {
    expect((await call('GET', '/sessions?from=2026-12-01&to=2027-03-01', 'ADMIN')).statusCode).toBe(400);
    expect((await call('GET', '/sessions?to=2026-12-01', 'ADMIN')).statusCode).toBe(400);
  });
});

describe('daily job against the real database (S-24, S-26)', () => {
  it('tops up sessions as time moves on and never duplicates, even if generatedThrough is lost', async () => {
    const id = await createBatch();
    const generator = new SessionGenerator(clock);
    const uow = new PrismaUnitOfWork(ctx.prisma);

    expect(await generator.extendAll(uow)).toEqual({ batches: 1, created: 0 }); // nothing missing yet
    await ctx.prisma.batch.update({ where: { id }, data: { generatedThrough: null } });
    expect((await generator.extendAll(uow)).created).toBe(0); // the unique key skips existing rows

    clock.advanceMinutes(7 * 24 * 60); // a week later the horizon moves forward
    const next = await generator.extendAll(uow);
    expect(next.created).toBe(2); // Thu 28 Jan and Tue 2 Feb
    expect(await ctx.prisma.session.count({ where: { batchId: id } })).toBe(19);
    clock.current = new Date('2026-12-01T04:30:00Z'); // restore for the other tests
  });
});
