import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { FakeClock } from './fakes.js';
import { createTestContext, createUser, loginAs, resetDatabase, TEST_PASSWORD, WEB_ORIGIN, type TestContext } from './helpers.js';

// Tue 1 Dec 2026, 10:00 IST. Quarter 2026-Q4.
const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
let ctx: TestContext;
let batchId: string;
let aarav: string;
let skillA: string;
let skillB: string;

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

const write = async (extra: object = {}, role: RoleName = 'COACH') =>
  api('PUT', '/evaluations', await as(role), {
    childId: aarav, batchId, period: '2026-Q4',
    scores: [{ skillId: skillA, rating: 4, notes: 'Steady' }, { skillId: skillB, rating: 3 }],
    strengths: 'Listens well', submit: false, ...extra,
  });
const decide = async (id: string, body: object, role: RoleName = 'SUPER_COACH') => api('POST', `/evaluations/${id}/decide`, await as(role), body);

beforeEach(async () => {
  clock.current = new Date('2026-12-01T04:30:00Z');
  await resetDatabase(ctx.prisma);
  const center = await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '#1063, Munusamy Salai, Chennai' } });
  const program = await ctx.prisma.program.create({ data: { name: 'Movers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60, defaultSessionsTotal: 24 } });
  batchId = (await api('POST', '/batches', await as('ADMIN'), { programId: program.id, centerId: center.id, name: 'Movers KK', daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00', capacity: 10, validFrom: '2026-12-01' })).json().batch.id;
  const sessions = (await api('GET', `/sessions?from=2026-12-01&to=2026-12-15&batchId=${batchId}`, await as('ADMIN'))).json().items as Array<{ id: string }>;
  await as('COACH');
  const coachUser = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'coach@test.local' } });
  const coach = await ctx.prisma.coach.create({ data: { userId: coachUser.id, code: 'COACH-0001', joinedOn: new Date('2026-01-01') } });
  const res = await api('POST', '/coach-assignments', await as('SUPER_COACH'), { coachId: coach.id, role: 'COACH_1', sessionIds: [sessions[0]!.id] });
  expect(res.statusCode, res.body).toBe(201);
  const child = await ctx.prisma.child.create({ data: { code: 'LS-2026-0001', firstName: 'Aarav', lastName: 'K', dob: new Date('2022-01-01') } });
  aarav = child.id;
  await ctx.prisma.enrolment.create({
    data: { childId: aarav, batchId, programId: program.id, startDate: new Date('2026-12-01'), firstSessionDate: new Date('2026-12-01'), baseEndDate: new Date('2027-03-01'), endDate: new Date('2027-03-01'), sessionsTotal: 24, activatedBy: coachUser.id },
  });
  const sc = await as('SUPER_COACH');
  skillA = (await api('POST', '/evaluation-skills', sc, { name: 'Balance', description: 'Body control' })).json().id;
  skillB = (await api('POST', '/evaluation-skills', sc, { name: 'Running' })).json().id;
});

describe('skills', () => {
  it('the Super Coach manages the list; coaches read the active ones; a coach cannot change it', async () => {
    const sc = await as('SUPER_COACH');
    expect((await api('POST', '/evaluation-skills', sc, { name: 'balance' })).statusCode).toBe(409); // same name, any case
    expect((await api('PATCH', `/evaluation-skills/${skillB}`, sc, { status: 'INACTIVE' })).statusCode).toBe(204);
    const active = (await api('GET', '/evaluation-skills?activeOnly=true', await as('COACH'))).json().items as Array<{ name: string }>;
    expect(active.map((s) => s.name)).toEqual(['Balance']);
    expect((await api('POST', '/evaluation-skills', await as('COACH'), { name: 'Agility' })).statusCode).toBe(403);
    expect((await api('POST', '/evaluation-skills', await as('ADMIN'), { name: 'Agility' })).statusCode).toBe(403);
    expect((await api('GET', '/evaluation-skills', await as('PARENT'))).statusCode).toBe(200); // the list is not secret; evaluations are
    expect(await ctx.prisma.auditLog.count({ where: { action: 'evaluation_skill.update' } })).toBe(1);
  });
});

describe('writing', () => {
  it('EV-02 + EV-03 a draft may be partial, can be saved again, and keeps one row per child per quarter', async () => {
    const first = await write({ scores: [{ skillId: skillA, notes: 'only a note' }] });
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json().status).toBe('DRAFT');
    const second = await write({ scores: [{ skillId: skillA, rating: 5 }, { skillId: skillB, rating: 2 }] });
    expect(second.json().id).toBe(first.json().id);
    expect(await ctx.prisma.childEvaluation.count()).toBe(1);
    const row = (await api('GET', `/evaluations/${first.json().id}`, await as('COACH'))).json();
    expect(row.scores.map((s: { coachRating: number }) => s.coachRating)).toEqual([5, 2]);
    expect(row.child.name).toBe('Aarav K');
  });

  it('EV-03 submitting needs every active skill rated, whole numbers 1 to 5, only skills on the form', async () => {
    const partial = await write({ submit: true, scores: [{ skillId: skillA, rating: 4 }] });
    expect(partial.statusCode).toBe(422);
    expect(partial.json().code).toBe('INCOMPLETE_EVALUATION');
    expect((await write({ scores: [{ skillId: skillA, rating: 6 }] })).statusCode).toBe(400);
    expect((await write({ scores: [{ skillId: skillA, rating: 3.5 }] })).statusCode).toBe(400);
    expect((await write({ scores: [{ skillId: '018f0000-0000-7000-8000-000000000000', rating: 3 }] })).json().code).toBe('BAD_SKILL');
    await api('PATCH', `/evaluation-skills/${skillB}`, await as('SUPER_COACH'), { status: 'INACTIVE' });
    expect((await write({ submit: true, scores: [{ skillId: skillA, rating: 4 }] })).statusCode).toBe(200); // the inactive skill is no longer needed
  });

  it('EV-01 only a coach, only for a child in a batch they teach this quarter', async () => {
    expect((await write({}, 'SUPER_COACH')).statusCode).toBe(403);
    expect((await write({}, 'ADMIN')).statusCode).toBe(403);
    expect((await write({}, 'PARENT')).statusCode).toBe(403);

    const stranger = await ctx.prisma.child.create({ data: { code: 'LS-2026-0002', firstName: 'Diya', dob: new Date('2022-01-01') } });
    const res = await write({ childId: stranger.id }); // not enrolled anywhere
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('NOT_YOUR_CHILD');

    const other = await createUser(ctx.prisma, 'COACH', 'other.coach@test.local');
    await ctx.prisma.coach.create({ data: { userId: other.id, code: 'COACH-0002', joinedOn: new Date('2026-01-01') } });
    const login = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'other.coach@test.local', password: TEST_PASSWORD } });
    const cookie = `ls_session=${login.cookies.find((c) => c.name === 'ls_session')!.value}`;
    const mine = await write(); // this coach teaches the batch, the other one does not
    expect(mine.statusCode).toBe(200);
    const res2 = await api('PUT', '/evaluations', { cookie, origin: WEB_ORIGIN }, { childId: aarav, batchId, period: '2026-Q4', scores: [], submit: false });
    expect(res2.json().code).toBe('NOT_YOUR_CHILD');
  });

  it('EV-04 a quarter that has not started cannot be evaluated', async () => {
    const res = await write({ period: '2027-Q1' });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('PERIOD_NOT_STARTED');
  });

  it('EV-02 a submitted evaluation is locked', async () => {
    expect((await write({ submit: true })).statusCode).toBe(200);
    const again = await write();
    expect(again.statusCode).toBe(422);
    expect(again.json().code).toBe('EVALUATION_LOCKED');
  });
});

describe('the Super Coach decides', () => {
  it('EV-06 + EV-07 confirming may change a rating; the final ratings and the average are kept', async () => {
    const id = (await write({ submit: true })).json().id; // 4 and 3
    expect((await decide(id, { decision: 'CONFIRM' }, 'COACH')).statusCode).toBe(403);
    expect((await decide(id, { decision: 'CONFIRM' }, 'ADMIN')).statusCode).toBe(403);
    const res = await decide(id, { decision: 'CONFIRM', ratings: [{ skillId: skillB, rating: 5 }] });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ status: 'CONFIRMED', overall: 4.5 }); // (4 + 5) / 2
    const row = (await api('GET', `/evaluations/${id}`, await as('ADMIN'))).json();
    expect(row.scores.map((s: { coachRating: number; finalRating: number }) => [s.coachRating, s.finalRating])).toEqual([[4, 4], [3, 5]]); // the coach's own rating is kept
    expect(row.reviewedByName).toBeTruthy();
    const audit = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'evaluation.confirm' } });
    expect(JSON.stringify(audit.after)).toContain('"from":3');
    expect((await decide(id, { decision: 'CONFIRM' })).json().code).toBe('EVALUATION_NOT_PENDING'); // only once
  });

  it('EV-06 returning needs a note, unlocks the coach, and the coach can submit again', async () => {
    const id = (await write({ submit: true })).json().id;
    expect((await decide(id, { decision: 'RETURN' })).json().code).toBe('NOTE_REQUIRED');
    expect((await decide(id, { decision: 'RETURN', note: 'Add more detail on running' })).json()).toEqual({ status: 'RETURNED', overall: null });
    const seen = (await api('GET', `/evaluations/${id}`, await as('COACH'))).json();
    expect(seen).toMatchObject({ status: 'RETURNED', reviewNote: 'Add more detail on running' });
    const again = await write({ submit: true, scores: [{ skillId: skillA, rating: 5 }, { skillId: skillB, rating: 5 }] });
    expect(again.json()).toEqual({ id, status: 'SUBMITTED' });
    expect((await decide(id, { decision: 'CONFIRM' })).json().overall).toBe(5);
  });

  it('a draft cannot be decided; the queue shows only submitted ones', async () => {
    const draft = (await write()).json().id;
    expect((await decide(draft, { decision: 'CONFIRM' })).json().code).toBe('EVALUATION_NOT_PENDING');
    expect((await api('GET', '/evaluations/pending', await as('SUPER_COACH'))).json().items).toEqual([]);
    await write({ submit: true });
    const queue = (await api('GET', '/evaluations/pending', await as('SUPER_COACH'))).json().items;
    expect(queue).toHaveLength(1);
    expect((await api('GET', '/evaluations/pending', await as('COACH'))).statusCode).toBe(403);
  });
});

describe('reading', () => {
  it('EV-08 a coach sees their own, the Admin and Super Coach see all, a parent sees none', async () => {
    const id = (await write()).json().id;
    const others = await createUser(ctx.prisma, 'COACH', 'other.coach@test.local');
    await ctx.prisma.coach.create({ data: { userId: others.id, code: 'COACH-0002', joinedOn: new Date('2026-01-01') } });
    const login = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'other.coach@test.local', password: TEST_PASSWORD } });
    const stranger = { cookie: `ls_session=${login.cookies.find((c) => c.name === 'ls_session')!.value}`, origin: WEB_ORIGIN };

    expect((await api('GET', '/evaluations?period=2026-Q4', await as('COACH'))).json().items).toHaveLength(1);
    expect((await api('GET', '/evaluations', stranger)).json().items).toEqual([]);
    expect((await api('GET', `/evaluations/${id}`, stranger)).statusCode).toBe(403);
    for (const role of ['ADMIN', 'SUPER_COACH'] as const) expect((await api('GET', '/evaluations', await as(role))).json().items).toHaveLength(1);
    expect((await api('GET', '/evaluations', await as('PARENT'))).statusCode).toBe(403);
    expect((await api('GET', `/evaluations/${id}`, await as('PARENT'))).statusCode).toBe(403);
    expect((await api('GET', '/evaluations', {})).statusCode).toBe(401);
  });

  it('my performance counts the children the coach is responsible for and what they have handed in', async () => {
    const empty = (await api('GET', '/evaluations/my-performance', await as('COACH'))).json();
    expect(empty).toMatchObject({ period: '2026-Q4', children: 1, submitted: 0, confirmed: 0, submissionPct: 0, averageOverall: null });
    const id = (await write({ submit: true })).json().id;
    expect((await api('GET', '/evaluations/my-performance', await as('COACH'))).json()).toMatchObject({ submitted: 1, submissionPct: 100 });
    await decide(id, { decision: 'CONFIRM' });
    expect((await api('GET', '/evaluations/my-performance', await as('COACH'))).json()).toMatchObject({ submitted: 0, confirmed: 1, submissionPct: 100, averageOverall: 3.5 });
    expect((await api('GET', '/evaluations/my-performance', await as('SUPER_COACH'))).statusCode).toBe(403);
  });
});
