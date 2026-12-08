import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { FakeClock } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
let ctx: TestContext;
let coachId: string;
let centerId: string;

beforeAll(async () => {
  ctx = await createTestContext({}, { clock });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});

const as = async (role: RoleName) => ({ cookie: await loginAs(ctx, role), origin: WEB_ORIGIN });
type Method = 'GET' | 'POST';
const api = (method: Method, url: string, headers: Record<string, string>, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers, ...(payload ? { payload } : {}) });
const report = async (body: object = {}) =>
  api('POST', '/coach-issues', await as('SUPER_COACH'), { coachId, centerId, type: 'PUNCTUALITY', priority: 'HIGH', description: 'Arrived 20 minutes late twice this week', ...body });

beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  await as('COACH');
  const user = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'coach@test.local' } });
  coachId = (await ctx.prisma.coach.create({ data: { userId: user.id, code: 'COACH-0001', joinedOn: new Date('2026-01-01') } })).id;
  centerId = (await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '1 Main Road' } })).id;
});

describe('faculty issues (CI-01..CI-05)', () => {
  it('CI-01 only the Super Coach reports; the issue is saved with the reporter and audited', async () => {
    for (const role of ['ADMIN', 'COACH', 'PARENT'] as const) {
      expect((await api('POST', '/coach-issues', await as(role), { coachId, type: 'OTHER', priority: 'LOW', description: 'x' })).statusCode, role).toBe(403);
    }
    expect((await api('POST', '/coach-issues', { origin: WEB_ORIGIN }, { coachId, type: 'OTHER', priority: 'LOW', description: 'x' })).statusCode).toBe(401);
    const res = await report();
    expect(res.statusCode, res.body).toBe(201);
    const [row] = (await api('GET', '/coach-issues', await as('ADMIN'))).json().items;
    const sc = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'super_coach@test.local' } });
    expect(row).toMatchObject({ type: 'PUNCTUALITY', priority: 'HIGH', status: 'OPEN', coach: { id: coachId, code: 'COACH-0001' }, center: { id: centerId, name: 'KK Nagar' }, reportedByName: sc.fullName, resolvedByName: null });
    const audit = await ctx.prisma.auditLog.findMany({ where: { entityId: res.json().id } });
    expect(audit.map((a) => a.action)).toEqual(['coach_issue.report']);
  });

  it('CI-01 a coach who left cannot be reported, nor an unknown coach', async () => {
    expect((await report({ coachId: '01900000-0000-7000-8000-000000000000' })).statusCode).toBe(404);
    await ctx.prisma.coach.update({ where: { id: coachId }, data: { status: 'LEFT', leftOn: new Date('2026-11-30'), leftReason: 'Moved city' } });
    expect((await report()).json().code).toBe('COACH_LEFT');
  });

  it('CI-02 a description is required; the centre is optional but must exist', async () => {
    expect((await report({ description: '   ' })).statusCode).toBe(400);
    expect((await report({ centerId: '01900000-0000-7000-8000-000000000000' })).statusCode).toBe(404);
    expect((await report({ centerId: null })).statusCode).toBe(201);
    expect((await api('GET', '/coach-issues', await as('SUPER_COACH'))).json().items[0].center).toBeNull();
  });

  it('CI-03 Admin and Super Coach read (filterable); a coach and a parent cannot', async () => {
    await report();
    for (const role of ['ADMIN', 'SUPER_COACH'] as const) expect((await api('GET', '/coach-issues', await as(role))).json().items, role).toHaveLength(1);
    expect((await api('GET', '/coach-issues?status=RESOLVED', await as('ADMIN'))).json().items).toHaveLength(0);
    expect((await api('GET', `/coach-issues?coachId=${coachId}`, await as('ADMIN'))).json().items).toHaveLength(1);
    for (const role of ['COACH', 'PARENT'] as const) expect((await api('GET', '/coach-issues', await as(role))).statusCode, role).toBe(403);
  });

  it('CI-04 only the Admin resolves an open issue, with a note, once; CI-05 audited', async () => {
    const id = (await report()).json().id;
    const resolve = async (role: RoleName, note = 'Spoke to the coach; new reporting time agreed') => api('POST', `/coach-issues/${id}/resolve`, await as(role), { note });
    for (const role of ['SUPER_COACH', 'COACH'] as const) expect((await resolve(role)).statusCode, role).toBe(403);
    expect((await resolve('ADMIN', ' ')).statusCode).toBe(400);
    expect((await resolve('ADMIN')).statusCode).toBe(200);
    expect((await resolve('ADMIN')).json().code).toBe('ISSUE_NOT_OPEN');
    const [row] = (await api('GET', '/coach-issues', await as('SUPER_COACH'))).json().items;
    expect(row).toMatchObject({ status: 'RESOLVED', resolutionNote: 'Spoke to the coach; new reporting time agreed', resolvedAt: '2026-12-01T04:30:00.000Z' });
    expect(row.resolvedByName).toBeTruthy();
    const audit = await ctx.prisma.auditLog.findMany({ where: { entityId: id }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => a.action)).toEqual(['coach_issue.report', 'coach_issue.resolve']);
  });
});
