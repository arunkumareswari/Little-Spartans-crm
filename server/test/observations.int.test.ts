import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { FakeClock } from './fakes.js';
import { createTestContext, createUser, loginAs, resetDatabase, TEST_PASSWORD, WEB_ORIGIN, type TestContext } from './helpers.js';

// Tue 1 Dec 2026, 10:00 IST.
const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
let ctx: TestContext;
let batchId: string;
let aarav: string;
let balance: string;
let focus: string;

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

const observe = async (extra: object = {}, role: RoleName = 'COACH') =>
  api('POST', '/observations', await as(role), { childId: aarav, batchId, scores: [{ dimensionId: balance, score: 80 }, { dimensionId: focus, score: 65 }], keyObservations: ['Shows great teamwork'], coachNotes: 'Keen', ...extra });
const decide = async (id: string, body: object, role: RoleName = 'SUPER_COACH') => api('POST', `/observations/${id}/decide`, await as(role), body);
const profile = async (role: RoleName = 'COACH') => api('GET', `/children/${aarav}/development-profile`, await as(role));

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
  expect((await api('POST', '/coach-assignments', await as('SUPER_COACH'), { coachId: coach.id, role: 'COACH_1', sessionIds: [sessions[0]!.id] })).statusCode).toBe(201);
  aarav = (await ctx.prisma.child.create({ data: { code: 'LS-2026-0001', firstName: 'Aarav', dob: new Date('2022-01-01') } })).id;
  await ctx.prisma.enrolment.create({
    data: { childId: aarav, batchId, programId: program.id, startDate: new Date('2026-12-01'), firstSessionDate: new Date('2026-12-01'), baseEndDate: new Date('2027-03-01'), endDate: new Date('2027-03-01'), sessionsTotal: 24, activatedBy: coachUser.id },
  });
  const sc = await as('SUPER_COACH');
  balance = (await api('POST', '/development-dimensions', sc, { name: 'Balance' })).json().id;
  focus = (await api('POST', '/development-dimensions', sc, { name: 'Focus' })).json().id;
  expect((await api('POST', '/observation-points', sc, { text: 'Shows great teamwork' })).statusCode).toBe(201);
});

describe('lists (dimensions and lines)', () => {
  it('the Super Coach manages them; staff read them; others cannot write', async () => {
    const sc = await as('SUPER_COACH');
    expect((await api('POST', '/development-dimensions', sc, { name: 'balance' })).statusCode).toBe(409);
    expect((await api('POST', '/observation-points', sc, { text: 'shows great teamwork' })).statusCode).toBe(409);
    for (const role of ['COACH', 'ADMIN'] as const) {
      expect((await api('POST', '/development-dimensions', await as(role), { name: 'Agility' })).statusCode, role).toBe(403);
      expect((await api('POST', '/observation-points', await as(role), { text: 'Something new' })).statusCode, role).toBe(403);
    }
    expect((await api('PATCH', `/development-dimensions/${focus}`, sc, { status: 'INACTIVE' })).statusCode).toBe(204);
    expect(((await api('GET', '/development-dimensions?activeOnly=true', await as('COACH'))).json().items as Array<{ name: string }>).map((d) => d.name)).toEqual(['Balance']);
    expect(((await api('GET', '/observation-points', await as('COACH'))).json().items as Array<{ text: string }>).map((p) => p.text)).toEqual(['Shows great teamwork']);
  });
});

describe('submitting (OB-01 to OB-03)', () => {
  it('every active dimension, 0 to 100 in steps of 5, only lines on the list', async () => {
    expect((await observe({ scores: [{ dimensionId: balance, score: 80 }] })).json().code).toBe('INCOMPLETE_OBSERVATION');
    expect((await observe({ scores: [{ dimensionId: balance, score: 82 }, { dimensionId: focus, score: 60 }] })).json().code).toBe('BAD_SCORE');
    expect((await observe({ scores: [{ dimensionId: balance, score: 120 }, { dimensionId: focus, score: 60 }] })).statusCode).toBe(400);
    expect((await observe({ keyObservations: ['Made up line'] })).json().code).toBe('BAD_POINT');
    const ok = await observe();
    expect(ok.statusCode, ok.body).toBe(201);
    expect((await observe()).json().code).toBe('ALREADY_SUBMITTED'); // OB-02
  });

  it('only a coach, only for a child they teach', async () => {
    for (const role of ['SUPER_COACH', 'ADMIN', 'PARENT'] as const) expect((await observe({}, role)).statusCode, role).toBe(403);
    const other = await createUser(ctx.prisma, 'COACH', 'other.coach@test.local');
    await ctx.prisma.coach.create({ data: { userId: other.id, code: 'COACH-0002', joinedOn: new Date('2026-01-01') } });
    const login = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'other.coach@test.local', password: TEST_PASSWORD } });
    const stranger = { cookie: `ls_session=${login.cookies.find((c) => c.name === 'ls_session')!.value}`, origin: WEB_ORIGIN };
    const res = await api('POST', '/observations', stranger, { childId: aarav, batchId, scores: [{ dimensionId: balance, score: 80 }, { dimensionId: focus, score: 60 }] });
    expect(res.json().code).toBe('NOT_YOUR_CHILD');
    expect((await api('GET', `/children/${aarav}/development-profile`, stranger)).statusCode).toBe(403);
  });
});

describe('decisions and the profile (OB-04, OB-05)', () => {
  it('nothing shows until the Super Coach confirms; the profile keeps the one before for comparison', async () => {
    const first = (await observe()).json().id;
    expect((await profile()).json()).toMatchObject({ latest: null, previous: null });
    expect((await decide(first, { decision: 'CONFIRM' }, 'COACH')).statusCode).toBe(403);
    expect((await decide(first, { decision: 'CONFIRM' }, 'ADMIN')).statusCode).toBe(403);
    expect((await decide(first, { decision: 'CONFIRM' })).json()).toEqual({ status: 'CONFIRMED' });
    expect((await decide(first, { decision: 'CONFIRM' })).json().code).toBe('OBSERVATION_NOT_PENDING');

    clock.current = new Date('2026-12-08T04:30:00Z');
    const second = (await observe({ scores: [{ dimensionId: balance, score: 90 }, { dimensionId: focus, score: 70 }] })).json().id;
    await decide(second, { decision: 'CONFIRM' });
    const p = (await profile('ADMIN')).json();
    expect(p.latest.scores.map((s: { dimensionName: string; score: number }) => [s.dimensionName, s.score])).toEqual([['Balance', 90], ['Focus', 70]]);
    expect(p.previous.scores[0].score).toBe(80);
    expect(p.latest.keyObservations).toEqual(['Shows great teamwork']);
    expect((await profile('PARENT')).statusCode).toBe(403); // not their child
  });

  it('return and reject need a note and count for nothing; the coach may observe again', async () => {
    const id = (await observe()).json().id;
    expect((await decide(id, { decision: 'RETURN' })).json().code).toBe('NOTE_REQUIRED');
    expect((await decide(id, { decision: 'REJECT', note: 'Scores look copied' })).json()).toEqual({ status: 'REJECTED' });
    expect((await profile()).json().latest).toBeNull();
    expect((await observe()).statusCode).toBe(201);
    expect((await api('GET', '/observations?status=SUBMITTED', await as('SUPER_COACH'))).json().items).toHaveLength(1);
    expect((await api('GET', '/observations', await as('COACH'))).json().items).toHaveLength(2);
    expect((await api('GET', '/observations', await as('PARENT'))).statusCode).toBe(403);
    expect(await ctx.prisma.auditLog.count({ where: { action: 'observation.rejected' } })).toBe(1);
  });
});
