import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { FakeClock } from './fakes.js';
import { createTestContext, createUser, loginAs, resetDatabase, TEST_PASSWORD, WEB_ORIGIN, type TestContext } from './helpers.js';

// Tue 1 Dec 2026, 10:00 IST.
const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
let ctx: TestContext;
let programId: string;
let batchId: string;
let aarav: string;
let jump: string;
let hop: string;
let level: string;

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

const submitBadge = async (extra: object = {}, role: RoleName = 'COACH') =>
  api('POST', '/achievements', await as(role), { kind: 'BADGE', childId: aarav, batchId, itemId: jump, sessionDate: '2026-11-26', evidenceNotes: 'Did it', demonstrated: ['Two-foot takeoff'], ...extra });
const decide = async (id: string, body: object, role: RoleName = 'SUPER_COACH') => api('POST', `/achievements/${id}/decide`, await as(role), body);
const pathway = async (role: RoleName = 'COACH') => (await api('GET', `/children/${aarav}/achievements`, await as(role))).json();

beforeEach(async () => {
  clock.current = new Date('2026-12-01T04:30:00Z');
  await resetDatabase(ctx.prisma);
  const center = await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '#1063, Munusamy Salai, Chennai' } });
  const program = await ctx.prisma.program.create({ data: { name: 'Movers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60, defaultSessionsTotal: 24 } });
  programId = program.id;
  batchId = (await api('POST', '/batches', await as('ADMIN'), { programId, centerId: center.id, name: 'Movers KK', daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00', capacity: 10, validFrom: '2026-12-01' })).json().batch.id;
  const sessions = (await api('GET', `/sessions?from=2026-12-01&to=2026-12-15&batchId=${batchId}`, await as('ADMIN'))).json().items as Array<{ id: string }>;
  await as('COACH');
  const coachUser = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'coach@test.local' } });
  const coach = await ctx.prisma.coach.create({ data: { userId: coachUser.id, code: 'COACH-0001', joinedOn: new Date('2026-01-01') } });
  expect((await api('POST', '/coach-assignments', await as('SUPER_COACH'), { coachId: coach.id, role: 'COACH_1', sessionIds: [sessions[0]!.id] })).statusCode).toBe(201);
  aarav = (await ctx.prisma.child.create({ data: { code: 'LS-2026-0001', firstName: 'Aarav', dob: new Date('2022-01-01') } })).id;
  await ctx.prisma.enrolment.create({
    data: { childId: aarav, batchId, programId, startDate: new Date('2026-12-01'), firstSessionDate: new Date('2026-12-01'), baseEndDate: new Date('2027-03-01'), endDate: new Date('2027-03-01'), sessionsTotal: 24, activatedBy: coachUser.id },
  });
  const sc = await as('SUPER_COACH');
  jump = (await api('POST', '/badges', sc, { programId, name: 'Jumping', category: 'Locomotor', iconType: 'rabbit', demonstrates: ['Two-foot takeoff', 'Soft landing'] })).json().id;
  hop = (await api('POST', '/badges', sc, { programId, name: 'Hopping', category: 'Locomotor' })).json().id;
  level = (await api('POST', '/milestones', sc, { programId: null, title: '25 sessions', category: 'Attendance' })).json().id;
});

describe('catalogue (BM-01)', () => {
  it('the Super Coach manages it; staff read it; others cannot write', async () => {
    const sc = await as('SUPER_COACH');
    expect((await api('POST', '/badges', sc, { programId, name: 'jumping', category: 'x1' })).statusCode).toBe(409); // same name, any case
    expect((await api('PATCH', `/badges/${hop}`, sc, { status: 'INACTIVE' })).statusCode).toBe(204);
    expect(((await api('GET', '/badges?activeOnly=true', await as('COACH'))).json().items as Array<{ name: string }>).map((b) => b.name)).toEqual(['Jumping']);
    for (const role of ['COACH', 'ADMIN'] as const) {
      expect((await api('POST', '/badges', await as(role), { programId, name: 'Rolling', category: 'Locomotor' })).statusCode, role).toBe(403);
      expect((await api('POST', '/milestones', await as(role), { programId: null, title: 'Another', category: 'Other' })).statusCode, role).toBe(403);
    }
    expect(await ctx.prisma.auditLog.count({ where: { action: 'badge.update' } })).toBe(1);
  });
});

describe('progress (BM-02, BM-03, BM-07)', () => {
  const put = async (extra: object = {}, role: RoleName = 'COACH') => api('PUT', `/children/${aarav}/badge-progress`, await as(role), { batchId, badgeId: jump, progressPct: 60, ...extra });

  it('the coach sets progress and the pathway shows Locked, In Progress, Ready for Review, Completed', async () => {
    expect((await pathway()).badges.map((b: { name: string; state: string }) => [b.name, b.state])).toEqual([['Jumping', 'LOCKED'], ['Hopping', 'LOCKED']]);
    expect((await put()).statusCode).toBe(204);
    const p = await pathway();
    expect(p.badges[0]).toMatchObject({ state: 'IN_PROGRESS', progressPct: 60 });
    expect(p.overallPct).toBe(0);
    const id = (await submitBadge()).json().id;
    expect((await pathway()).badges[0].state).toBe('READY_FOR_ASSESSMENT');
    await decide(id, { decision: 'CONFIRM' });
    const done = await pathway();
    expect(done.badges[0]).toMatchObject({ state: 'COMPLETED', progressPct: 100 });
    expect(done.overallPct).toBe(50);
    expect((await put({ progressPct: 30 })).json().code).toBe('ALREADY_ACHIEVED');
  });

  it('whole steps of 5, and only for the coach\'s own child and the batch\'s program', async () => {
    expect((await put({ progressPct: 62 })).json().code).toBe('BAD_PROGRESS');
    expect((await put({ progressPct: 101 })).statusCode).toBe(400);
    expect((await put({}, 'SUPER_COACH')).statusCode).toBe(403);
    const other = await ctx.prisma.program.create({ data: { name: 'Athletics', family: 'MULTI_SPORTS', minAgeMonths: 60, maxAgeMonths: 96, defaultSessionsTotal: 24 } });
    const foreign = (await api('POST', '/badges', await as('SUPER_COACH'), { programId: other.id, name: 'Sprint', category: 'Speed' })).json().id;
    expect((await put({ badgeId: foreign })).json().code).toBe('NOT_IN_PROGRAM');
    const stranger = await ctx.prisma.child.create({ data: { code: 'LS-2026-0002', firstName: 'Diya', dob: new Date('2022-01-01') } });
    const res = await api('PUT', `/children/${stranger.id}/badge-progress`, await as('COACH'), { batchId, badgeId: jump, progressPct: 30 });
    expect(res.json().code).toBe('NOT_YOUR_CHILD');
  });
});

describe('submitting (BM-04, BM-05)', () => {
  it('a badge needs a ticked item and a session date that is not in the future', async () => {
    expect((await submitBadge({ demonstrated: [] })).json().code).toBe('DEMONSTRATED_REQUIRED');
    expect((await submitBadge({ sessionDate: '2026-12-02' })).json().code).toBe('FUTURE_SESSION_DATE');
    expect((await submitBadge({ sessionDate: '2026-12-01' })).statusCode).toBe(201);
  });

  it('a milestone for every program can be submitted; only one open at a time; none once confirmed; again after a return', async () => {
    const body = { kind: 'MILESTONE', childId: aarav, batchId, itemId: level, sessionDate: '2026-11-30', demonstrated: [] };
    const first = await api('POST', '/achievements', await as('COACH'), body);
    expect(first.statusCode, first.body).toBe(201);
    expect((await api('POST', '/achievements', await as('COACH'), body)).json().code).toBe('ALREADY_SUBMITTED');
    await decide(first.json().id, { decision: 'RETURN', note: 'Add the date' });
    const again = await api('POST', '/achievements', await as('COACH'), body);
    expect(again.statusCode).toBe(201);
    await decide(again.json().id, { decision: 'CONFIRM' });
    expect((await api('POST', '/achievements', await as('COACH'), body)).json().code).toBe('ALREADY_ACHIEVED');
    expect((await pathway()).milestones[0]).toMatchObject({ achieved: true, pending: false });
  });

  it('only a coach, only for their own child', async () => {
    for (const role of ['SUPER_COACH', 'ADMIN', 'PARENT'] as const) expect((await submitBadge({}, role)).statusCode, role).toBe(403);
    const other = await createUser(ctx.prisma, 'COACH', 'other.coach@test.local');
    await ctx.prisma.coach.create({ data: { userId: other.id, code: 'COACH-0002', joinedOn: new Date('2026-01-01') } });
    const login = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'other.coach@test.local', password: TEST_PASSWORD } });
    const stranger = { cookie: `ls_session=${login.cookies.find((c) => c.name === 'ls_session')!.value}`, origin: WEB_ORIGIN };
    const res = await api('POST', '/achievements', stranger, { kind: 'BADGE', childId: aarav, batchId, itemId: jump, sessionDate: '2026-11-26', demonstrated: ['x'] });
    expect(res.json().code).toBe('NOT_YOUR_CHILD');
    expect((await api('GET', `/children/${aarav}/achievements`, stranger)).statusCode).toBe(403);
  });
});

describe('the Super Coach decides (BM-06)', () => {
  it('confirm, return and reject; the latter two need a note; only a submitted one; only the Super Coach', async () => {
    const id = (await submitBadge()).json().id;
    expect((await decide(id, { decision: 'CONFIRM' }, 'COACH')).statusCode).toBe(403);
    expect((await decide(id, { decision: 'CONFIRM' }, 'ADMIN')).statusCode).toBe(403);
    expect((await decide(id, { decision: 'REJECT' })).json().code).toBe('NOTE_REQUIRED');
    expect((await decide(id, { decision: 'RETURN' })).json().code).toBe('NOTE_REQUIRED');
    expect((await decide(id, { decision: 'REJECT', note: 'Not yet' })).json()).toEqual({ status: 'REJECTED' });
    expect((await decide(id, { decision: 'CONFIRM' })).json().code).toBe('ACHIEVEMENT_NOT_PENDING');
    expect((await pathway()).badges[0].state).toBe('LOCKED'); // a rejected claim counts for nothing
    const again = (await submitBadge()).json().id;
    expect((await decide(again, { decision: 'CONFIRM' })).json()).toEqual({ status: 'CONFIRMED' });
    expect(await ctx.prisma.auditLog.count({ where: { action: 'achievement.confirmed' } })).toBe(1);
  });

  it('the queue and the lists: a coach sees their own, the Super Coach and Admin all, a parent none', async () => {
    await submitBadge();
    expect((await api('GET', '/achievements?status=SUBMITTED', await as('SUPER_COACH'))).json().items).toHaveLength(1);
    expect((await api('GET', '/achievements', await as('ADMIN'))).json().items).toHaveLength(1);
    const mine = (await api('GET', '/achievements', await as('COACH'))).json().items[0];
    expect(mine).toMatchObject({ kind: 'BADGE', status: 'SUBMITTED', child: { name: 'Aarav' }, item: { name: 'Jumping', iconType: 'rabbit' }, batch: { centerName: 'KK Nagar', programName: 'Movers' } });
    expect((await api('GET', '/achievements', await as('PARENT'))).statusCode).toBe(403);
    expect((await api('GET', '/achievements', {})).statusCode).toBe(401);
  });
});
