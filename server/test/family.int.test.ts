import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { FakeClock } from './fakes.js';
import { createTestContext, createUser, loginAs, resetDatabase, TEST_PASSWORD, WEB_ORIGIN, type TestContext } from './helpers.js';

// Tue 1 Dec 2026, 10:00 IST.
const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
let ctx: TestContext;
let batchId: string;
let aarav: string;
let diya: string;
let skill: string;
let badge: string;
let milestone: string;
let dimension: string;

beforeAll(async () => {
  ctx = await createTestContext({}, { clock });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});

const as = async (role: RoleName) => ({ cookie: await loginAs(ctx, role), origin: WEB_ORIGIN });
type Method = 'GET' | 'POST' | 'PATCH' | 'PUT';
const api = (method: Method, url: string, headers: Record<string, string>, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers, ...(payload ? { payload } : {}) });

const guardian = async (userId: string, phone: string, childId: string) => {
  const parent = await ctx.prisma.parent.create({ data: { userId, fullName: 'Karthik K', phoneE164: phone, relationship: 'FATHER' } });
  await ctx.prisma.guardianship.create({ data: { parentId: parent.id, childId, isPrimary: true } });
};

beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  const admin = await as('ADMIN');
  const sc = await as('SUPER_COACH');
  const center = await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '#1063, Munusamy Salai, Chennai' } });
  const program = await ctx.prisma.program.create({ data: { name: 'Movers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60, defaultSessionsTotal: 24 } });
  batchId = (await api('POST', '/batches', admin, { programId: program.id, centerId: center.id, name: 'Movers KK', daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00', capacity: 10, validFrom: '2026-12-01' })).json().batch.id;
  const sessions = (await api('GET', `/sessions?from=2026-12-01&to=2026-12-15&batchId=${batchId}`, admin)).json().items as Array<{ id: string }>;
  await as('COACH');
  const coachUser = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'coach@test.local' } });
  const coach = await ctx.prisma.coach.create({ data: { userId: coachUser.id, code: 'COACH-0001', joinedOn: new Date('2026-01-01') } });
  await api('POST', '/coach-assignments', sc, { coachId: coach.id, role: 'COACH_1', sessionIds: [sessions[0]!.id] });
  for (const [name, set] of [['Aarav', (id: string) => (aarav = id)], ['Diya', (id: string) => (diya = id)]] as const) {
    const child = await ctx.prisma.child.create({ data: { code: `LS-2026-${name}`, firstName: name, lastName: 'K', dob: new Date('2022-01-01') } });
    set(child.id);
    await ctx.prisma.enrolment.create({ data: { childId: child.id, batchId, programId: program.id, startDate: new Date('2026-12-01'), firstSessionDate: new Date('2026-12-01'), baseEndDate: new Date('2027-03-01'), endDate: new Date('2027-03-01'), sessionsTotal: 24, activatedBy: coachUser.id } });
  }
  await as('PARENT');
  const parentUser = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'parent@test.local' } });
  await guardian(parentUser.id, '+919800000001', aarav);
  skill = (await api('POST', '/evaluation-skills', sc, { name: 'Balance' })).json().id;
  badge = (await api('POST', '/badges', sc, { programId: program.id, name: 'Beam Star', category: 'Balance', demonstrates: ['Walks the beam'] })).json().id;
  milestone = (await api('POST', '/milestones', sc, { programId: null, title: 'First Term', category: 'Attendance' })).json().id;
  dimension = (await api('POST', '/development-dimensions', sc, { name: 'Balance' })).json().id;
});

describe('the parent\'s children (FM-01)', () => {
  it('lists only the children they are guardian of; staff are refused', async () => {
    const res = await api('GET', '/family/children', await as('PARENT'));
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().items).toEqual([{ id: aarav, code: 'LS-2026-Aarav', name: 'Aarav K', dob: '2022-01-01', enrolments: [{ batchId, batchName: 'Movers KK', programName: 'Movers', centerName: 'KK Nagar', startDate: '2026-12-01' }] }]);
    for (const role of ['ADMIN', 'COACH'] as const) expect((await api('GET', '/family/children', await as(role))).statusCode, role).toBe(403);
  });
});

describe('progress the parent may read (EV-10, BM-09, OB-06)', () => {
  it('confirmed only, own child only', async () => {
    const coach = await as('COACH');
    const sc = await as('SUPER_COACH');
    const parent = await as('PARENT');
    // Nothing confirmed yet: everything open stays hidden.
    const ev = (await api('PUT', '/evaluations', coach, { childId: aarav, batchId, period: '2026-Q4', scores: [{ skillId: skill, rating: 3, notes: 'Wobbly' }], submit: true })).json().id;
    await api('POST', '/achievements', coach, { kind: 'MILESTONE', childId: aarav, batchId, itemId: milestone, sessionDate: '2026-12-01', evidenceNotes: 'Done' });
    const badgePost = await api('POST', '/achievements', coach, { kind: 'BADGE', childId: aarav, batchId, itemId: badge, sessionDate: '2026-12-01', evidenceNotes: 'Done', demonstrated: ['Walks the beam'] });
    expect(badgePost.statusCode, badgePost.body).toBe(201);
    const obs = (await api('POST', '/observations', coach, { childId: aarav, batchId, scores: [{ dimensionId: dimension, score: 60 }] })).json().id;
    expect((await api('GET', `/evaluations?childId=${aarav}`, parent)).json().items).toEqual([]);
    const pathway = (await api('GET', `/children/${aarav}/achievements`, parent)).json();
    expect(pathway.badges[0].state).toBe('LOCKED');
    expect(pathway.milestones[0].pending).toBe(false);
    expect((await api('GET', `/children/${aarav}/development-profile`, parent)).json().latest).toBeNull();

    // Confirmed (with the Super Coach's own rating): visible, with the final rating only.
    expect((await api('POST', `/evaluations/${ev}/decide`, sc, { decision: 'CONFIRM', note: 'Bumped up', ratings: [{ skillId: skill, rating: 4 }] })).statusCode).toBeLessThan(300);
    await api('POST', `/observations/${obs}/decide`, sc, { decision: 'CONFIRM' });
    const badgeSub = ((await api('GET', '/achievements?status=SUBMITTED', sc)).json().items as Array<{ id: string; kind: string }>).find((x) => x.kind === 'BADGE')!;
    await api('POST', `/achievements/${badgeSub.id}/decide`, sc, { decision: 'CONFIRM' });
    const after = (await api('GET', `/children/${aarav}/achievements`, parent)).json();
    expect(after.badges[0]).toMatchObject({ state: 'COMPLETED', confirmation: { coachName: expect.any(String), verifiedByName: expect.any(String), demonstrated: ['Walks the beam'] } });
    expect(after.milestones[0].confirmation).toBeNull();
    const evs = (await api('GET', `/evaluations?childId=${aarav}`, parent)).json().items;
    expect(evs).toHaveLength(1);
    expect(evs[0].scores[0]).toMatchObject({ coachRating: 4, finalRating: 4, notes: null });
    expect(evs[0].reviewNote).toBeNull();
    expect((await api('GET', `/children/${aarav}/development-profile`, parent)).json().latest.scores[0].score).toBe(60);

    // Someone else's child, or no child named: refused.
    expect((await api('GET', `/evaluations?childId=${diya}`, parent)).statusCode).toBe(403);
    expect((await api('GET', '/evaluations', parent)).statusCode).toBe(403);
    expect((await api('GET', `/children/${diya}/achievements`, parent)).statusCode).toBe(403);
    expect((await api('GET', `/children/${diya}/development-profile`, parent)).statusCode).toBe(403);
    // Lists of submissions stay staff-only.
    expect((await api('GET', '/achievements', parent)).statusCode).toBe(403);
    expect((await api('GET', '/observations', parent)).statusCode).toBe(403);
  });

  it('a second parent of another child cannot read the first child', async () => {
    const other = await createUser(ctx.prisma, 'PARENT', 'other.parent@test.local');
    await guardian(other.id, '+919800000002', diya);
    const login = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'other.parent@test.local', password: TEST_PASSWORD } });
    const h = { cookie: `ls_session=${login.cookies.find((c) => c.name === 'ls_session')!.value}`, origin: WEB_ORIGIN };
    expect((await api('GET', '/family/children', h)).json().items.map((c: { name: string }) => c.name)).toEqual(['Diya K']);
    expect((await api('GET', `/children/${aarav}/development-profile`, h)).statusCode).toBe(403);
  });
});
