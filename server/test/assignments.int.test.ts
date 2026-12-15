import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { FakeClock } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

// "Now" = Tue 1 Dec 2026, 10:00 IST. Both batches run Tue/Thu 17:00-18:00 from today.
const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
const START = new Date('2026-12-01T04:30:00Z');
let ctx: TestContext;
let batchA: string;
let batchB: string;
let ravi: string;
let meena: string;

beforeAll(async () => {
  ctx = await createTestContext({}, { clock });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});

const as = async (role: RoleName) => ({ cookie: await loginAs(ctx, role), origin: WEB_ORIGIN });
type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
const api = (method: Method, url: string, headers: Record<string, string>, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers, ...(payload ? { payload } : {}) });
const confirm = { confirm: true, reason: 'Coach asked for cover' };
const range = { from: '2026-12-01', to: '2026-12-15' };

async function sessionsOf(batchId: string) {
  const res = await api('GET', `/sessions?from=2026-12-01&to=2026-12-15&batchId=${batchId}`, await as('ADMIN'));
  return res.json().items as { id: string; sessionDate: string; status: string }[];
}
async function makeCoach(email: string, name: string, phone: string) {
  const res = await api('POST', '/coaches', await as('ADMIN'), { fullName: name, email, phone });
  expect(res.statusCode, res.body).toBe(201);
  return res.json().coach.id as string;
}

beforeEach(async () => {
  clock.current = new Date(START);
  await resetDatabase(ctx.prisma);
  const admin = await as('ADMIN');
  const centreA = (await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '#1063, Munusamy Salai, Chennai' } })).id;
  const centreB = (await ctx.prisma.center.create({ data: { name: 'Anna Nagar', address: '12 Second Avenue, Chennai' } })).id;
  const program = await ctx.prisma.program.create({ data: { name: 'Multi-Sports Movers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60, defaultSessionsTotal: 24 } });
  const body = { programId: program.id, daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00', capacity: 10, validFrom: '2026-12-01' };
  batchA = (await api('POST', '/batches', admin, { ...body, centerId: centreA, name: 'Movers KK' })).json().batch.id;
  batchB = (await api('POST', '/batches', admin, { ...body, centerId: centreB, name: 'Movers Anna' })).json().batch.id;
  ravi = await makeCoach('ravi@academy.test', 'Ravi Kumar', '98400 11111');
  meena = await makeCoach('meena@academy.test', 'Meena S', '98400 22222');
});

describe('who may assign coaches: the Admin and the Super Coach', () => {
  it.each<[RoleName, number]>([['SUPER_COACH', 201], ['ADMIN', 201], ['COACH', 403], ['PARENT', 403]])('%s POST /coach-assignments → %i', async (role, expected) => {
    const res = await api('POST', '/coach-assignments', await as(role), { coachId: ravi, role: 'COACH_1', batchId: batchA, ...range });
    expect(res.statusCode, res.body).toBe(expected);
  });

  it.each<[RoleName, number]>([['ADMIN', 200], ['SUPER_COACH', 200], ['PARENT', 403]])('%s GET /coach-assignments → %i', async (role, expected) => {
    expect((await api('GET', '/coach-assignments?from=2026-12-01&to=2026-12-15', await as(role))).statusCode).toBe(expected);
  });

  it('the database itself refuses an assignment written by someone who is neither Admin nor Super Coach', async () => {
    const [session] = await sessionsOf(batchA);
    await as('COACH'); // makes the user
    const coachUser = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'coach@test.local' } });
    await expect(ctx.prisma.coachAssignment.create({ data: { sessionId: session!.id, coachId: ravi, role: 'COACH_1', assignedBy: coachUser.id } })).rejects.toThrow(/Admin or a Super Coach/);
  });
});

describe('assigning a coach to a batch range', () => {
  it('A-01 assigns every upcoming session in the range, audits once and queues an event; admin can read them', async () => {
    const sc = await as('SUPER_COACH');
    const res = await api('POST', '/coach-assignments', sc, { coachId: ravi, role: 'COACH_1', batchId: batchA, ...range });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toEqual({ created: 5, alreadyAssigned: 0, skipped: 0 }); // Dec 1, 3, 8, 10, 15
    const list = (await api('GET', '/coach-assignments?from=2026-12-01&to=2026-12-15', await as('ADMIN'))).json().items;
    expect(list).toHaveLength(5);
    expect(list[0]).toMatchObject({ role: 'COACH_1', coach: { name: 'Ravi Kumar' }, session: { sessionDate: '2026-12-01', batch: { name: 'Movers KK' }, center: { name: 'KK Nagar' } } });
    expect(await ctx.prisma.auditLog.count({ where: { action: 'coach_assignment.create' } })).toBe(1);
    expect(await ctx.prisma.domainEvent.count({ where: { type: 'COACH_ASSIGNED' } })).toBe(1);
  });

  it('can be limited to some weekdays, and repeating it is harmless', async () => {
    const sc = await as('SUPER_COACH');
    const tuesdays = { coachId: ravi, role: 'COACH_1', batchId: batchA, ...range, weekdays: [2] };
    expect((await api('POST', '/coach-assignments', sc, tuesdays)).json()).toEqual({ created: 3, alreadyAssigned: 0, skipped: 0 });
    expect((await api('POST', '/coach-assignments', sc, tuesdays)).json()).toEqual({ created: 0, alreadyAssigned: 3, skipped: 0 });
  });

  it('A-04 one coach per COACH_n slot, but a second coach can take another slot', async () => {
    const sc = await as('SUPER_COACH');
    await api('POST', '/coach-assignments', sc, { coachId: ravi, role: 'COACH_1', batchId: batchA, ...range });
    const taken = await api('POST', '/coach-assignments', sc, { coachId: meena, role: 'COACH_1', batchId: batchA, ...range });
    expect(taken.statusCode).toBe(422);
    expect(taken.json().code).toBe('ROLE_TAKEN');
    expect((await api('POST', '/coach-assignments', sc, { coachId: meena, role: 'COACH_2', batchId: batchA, ...range })).statusCode).toBe(201);
    // Meena is now teaching at KK Nagar, so she cannot also train at Anna Nagar at the same time.
    expect((await api('POST', '/coach-assignments', sc, { coachId: meena, role: 'TRAINEE', batchId: batchB, ...range })).json().code).toBe('COACH_CLASH');
  });

  it('A-03 a coach cannot be in two places at the same time, and nothing is assigned when one session clashes', async () => {
    const sc = await as('SUPER_COACH');
    await api('POST', '/coach-assignments', sc, { coachId: ravi, role: 'COACH_1', batchId: batchA, from: '2026-12-01', to: '2026-12-01' });
    const clash = await api('POST', '/coach-assignments', sc, { coachId: ravi, role: 'COACH_1', batchId: batchB, ...range });
    expect(clash.statusCode).toBe(422);
    expect(clash.json()).toMatchObject({ code: 'COACH_CLASH' });
    expect(clash.json().detail).toContain('Movers KK');
    const anna = (await api('GET', `/coach-assignments?from=2026-12-01&to=2026-12-15&batchId=${batchB}`, sc)).json().items;
    expect(anna).toHaveLength(0);
  });

  it('A-02 only an active coach can be assigned', async () => {
    const admin = await as('ADMIN');
    const coach = (await api('GET', `/coaches/${meena}`, admin)).json();
    await api('POST', `/coaches/${meena}/deactivate`, admin, { confirm: true, reason: 'Left', version: coach.version });
    const res = await api('POST', '/coach-assignments', await as('SUPER_COACH'), { coachId: meena, role: 'COACH_1', batchId: batchA, ...range });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('COACH_NOT_ACTIVE');
  });

  it('A-01 sessions that are past, cancelled or on a holiday are skipped for a range and refused when picked by id', async () => {
    const admin = await as('ADMIN');
    const sessions = await sessionsOf(batchA);
    const dec3 = sessions.find((s) => s.sessionDate === '2026-12-03')!;
    await api('POST', `/sessions/${dec3.id}/cancel`, admin, confirm);
    const sc = await as('SUPER_COACH');
    expect((await api('POST', '/coach-assignments', sc, { coachId: ravi, role: 'COACH_1', batchId: batchA, ...range })).json()).toEqual({ created: 4, alreadyAssigned: 0, skipped: 1 });
    const byId = await api('POST', '/coach-assignments', sc, { coachId: meena, role: 'COACH_1', sessionIds: [dec3.id] });
    expect(byId.statusCode).toBe(422);
    expect(byId.json().code).toBe('SESSION_NOT_ASSIGNABLE');
  });

  it('validation: either sessions or a batch range', async () => {
    const sc = await as('SUPER_COACH');
    expect((await api('POST', '/coach-assignments', sc, { coachId: ravi, role: 'COACH_1' })).statusCode).toBe(400);
    expect((await api('POST', '/coach-assignments', sc, { coachId: ravi, role: 'BOSS', batchId: batchA, ...range })).statusCode).toBe(400);
    expect((await api('POST', '/coach-assignments', sc, { coachId: ravi, role: 'COACH_1', batchId: batchA, from: '2026-12-10', to: '2026-12-01' })).statusCode).toBe(400);
  });
});

describe('availability, change and remove', () => {
  it('availability shows who is already busy at that time', async () => {
    const sc = await as('SUPER_COACH');
    await api('POST', '/coach-assignments', sc, { coachId: ravi, role: 'COACH_1', batchId: batchA, from: '2026-12-01', to: '2026-12-01' });
    const [dec1] = await sessionsOf(batchB);
    const res = await api('GET', `/coach-assignments/availability?sessionId=${dec1!.id}`, sc);
    expect(res.statusCode).toBe(200);
    const items = res.json().items as { name: string; free: boolean; busyWith: { batchName: string } | null }[];
    expect(items.find((i) => i.name === 'Ravi Kumar')).toMatchObject({ free: false, busyWith: { batchName: 'Movers KK' } });
    expect(items.find((i) => i.name === 'Meena S')).toMatchObject({ free: true, busyWith: null });
    expect((await api('GET', `/coach-assignments/availability?sessionId=${dec1!.id}`, await as('ADMIN'))).statusCode).toBe(200);
  });

  it('A-05 a swap or role change needs a reason, is audited, and respects clashes and slots', async () => {
    const sc = await as('SUPER_COACH');
    await api('POST', '/coach-assignments', sc, { coachId: ravi, role: 'COACH_1', batchId: batchA, from: '2026-12-01', to: '2026-12-01' });
    await api('POST', '/coach-assignments', sc, { coachId: meena, role: 'COACH_1', batchId: batchB, from: '2026-12-01', to: '2026-12-01' });
    const [kk, anna] = (await api('GET', '/coach-assignments?from=2026-12-01&to=2026-12-01', sc)).json().items as { id: string; coach: { name: string } }[];
    expect((await api('PATCH', `/coach-assignments/${kk!.id}`, sc, { coachId: meena })).statusCode).toBe(400); // no reason
    const clash = await api('PATCH', `/coach-assignments/${kk!.id}`, sc, { ...confirm, coachId: meena });
    expect(clash.statusCode).toBe(422);
    expect(clash.json().code).toBe('COACH_CLASH');
    const slot = await api('PATCH', `/coach-assignments/${kk!.id}`, sc, { ...confirm, role: 'COACH_2' });
    expect(slot.statusCode, slot.body).toBe(200);
    expect(await ctx.prisma.auditLog.count({ where: { action: 'coach_assignment.update' } })).toBe(1);
    expect(anna!.coach.name).toBe('Meena S');
  });

  it('removing needs a reason and frees the coach', async () => {
    const sc = await as('SUPER_COACH');
    await api('POST', '/coach-assignments', sc, { coachId: ravi, role: 'COACH_1', batchId: batchA, from: '2026-12-01', to: '2026-12-01' });
    const [a] = (await api('GET', '/coach-assignments?from=2026-12-01&to=2026-12-01', sc)).json().items as { id: string }[];
    expect((await api('DELETE', `/coach-assignments/${a!.id}`, sc, { confirm: true })).statusCode).toBe(400);
    expect((await api('DELETE', `/coach-assignments/${a!.id}`, sc, confirm)).statusCode).toBe(200);
    expect((await api('GET', '/coach-assignments?from=2026-12-01&to=2026-12-01', sc)).json().items).toHaveLength(0);
    expect((await api('POST', '/coach-assignments', sc, { coachId: ravi, role: 'COACH_1', batchId: batchB, from: '2026-12-01', to: '2026-12-01' })).statusCode).toBe(201);
    expect(await ctx.prisma.coachAssignment.count({ where: { status: 'REMOVED' } })).toBe(1);
  });
});

describe('how assignments interact with the rest of scheduling', () => {
  it('a rescheduled session keeps its coaches; a coach who is busy at the new time is dropped and reported', async () => {
    const sc = await as('SUPER_COACH');
    await api('POST', '/coach-assignments', sc, { coachId: ravi, role: 'COACH_1', batchId: batchA, from: '2026-12-01', to: '2026-12-01' });
    await api('POST', '/coach-assignments', sc, { coachId: meena, role: 'COACH_2', batchId: batchA, from: '2026-12-01', to: '2026-12-01' });
    const [dec1] = await sessionsOf(batchA);
    // Meena teaches the other centre's session on Fri 4 Dec 17:00 (moved there), which is where we move this one.
    const admin = await as('ADMIN');
    const annaDec3 = (await sessionsOf(batchB)).find((s) => s.sessionDate === '2026-12-03')!;
    const friday = await api('POST', `/sessions/${annaDec3.id}/reschedule`, admin, { ...confirm, date: '2026-12-04', startTime: '17:00' });
    await api('POST', '/coach-assignments', sc, { coachId: meena, role: 'COACH_1', sessionIds: [friday.json().to.id] });
    const moved = await api('POST', `/sessions/${dec1!.id}/reschedule`, admin, { ...confirm, date: '2026-12-04', startTime: '17:00' });
    expect(moved.statusCode, moved.body).toBe(200);
    const onNewDay = (await api('GET', `/coach-assignments?from=2026-12-04&to=2026-12-04&batchId=${batchA}`, sc)).json().items as { coach: { name: string } }[];
    expect(onNewDay.map((i) => i.coach.name)).toEqual(['Ravi Kumar']);
    const audit = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'session.reschedule', entityId: dec1!.id } });
    expect(audit.after).toMatchObject({ coachesCarried: 1 });
    expect((await api('GET', `/coach-assignments?from=2026-12-01&to=2026-12-01&batchId=${batchA}`, sc)).json().items).toHaveLength(0);
  });

  it('C-07 a coach with upcoming sessions cannot be deactivated until they are reassigned', async () => {
    await api('POST', '/coach-assignments', await as('SUPER_COACH'), { coachId: ravi, role: 'COACH_1', batchId: batchA, ...range });
    const admin = await as('ADMIN');
    const coach = (await api('GET', `/coaches/${ravi}`, admin)).json();
    const res = await api('POST', `/coaches/${ravi}/deactivate`, admin, { confirm: true, reason: 'Left', version: coach.version });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('COACH_HAS_UPCOMING_SESSIONS');
  });

  it('S-32 a session with a coach is cancelled, not deleted, when the batch schedule changes', async () => {
    await api('POST', '/coach-assignments', await as('SUPER_COACH'), { coachId: ravi, role: 'COACH_1', batchId: batchA, from: '2026-12-08', to: '2026-12-08' });
    const res = await api('PATCH', `/batches/${batchA}`, await as('ADMIN'), { ...confirm, daysOfWeek: [4] });
    expect(res.statusCode, res.body).toBe(200);
    const sessions = await sessionsOf(batchA);
    expect(sessions.find((s) => s.sessionDate === '2026-12-08')).toMatchObject({ status: 'CANCELLED' });
    expect(sessions.find((s) => s.sessionDate === '2026-12-15')).toBeUndefined();
  });

  it('the summary shows coverage per batch and the load per coach', async () => {
    const sc = await as('SUPER_COACH');
    await api('POST', '/coach-assignments', sc, { coachId: ravi, role: 'COACH_1', batchId: batchA, from: '2026-12-01', to: '2026-12-08' });
    const res = await api('GET', '/coach-assignments/summary?from=2026-12-01&to=2026-12-15', await as('ADMIN'));
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.batches.find((b: { name: string }) => b.name === 'Movers KK')).toMatchObject({ sessions: 5, covered: 3, coaches: [{ name: 'Ravi Kumar', sessions: 3 }] });
    expect(body.batches.find((b: { name: string }) => b.name === 'Movers Anna')).toMatchObject({ sessions: 5, covered: 0, coaches: [] });
    expect(body.coaches).toEqual([expect.objectContaining({ name: 'Ravi Kumar', sessions: 3, batches: [expect.objectContaining({ name: 'Movers KK' })] })]);
  });
});

describe('replacement history', () => {
  it('lists a coach swap with its reason, and is closed to parents', async () => {
    const sc = await as('SUPER_COACH');
    const [first] = await sessionsOf(batchA);
    await api('POST', '/coach-assignments', sc, { coachId: ravi, role: 'COACH_1', sessionIds: [first!.id] });
    const [mine] = (await api('GET', `/coach-assignments?from=${range.from}&to=${range.to}`, sc)).json().items;
    expect((await api('PATCH', `/coach-assignments/${mine.id}`, sc, { ...confirm, coachId: meena })).statusCode).toBe(200);
    const res = await api('GET', '/coach-assignments/replacements', sc);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().items).toMatchObject([{ originalCoach: { id: ravi }, replacementCoach: { id: meena }, reason: confirm.reason, status: 'ACTIVE', assignmentId: mine.id, attended: false }]);
    expect((await api('GET', '/coach-assignments/replacements', await as('PARENT'))).statusCode).toBe(403);
  });
});
