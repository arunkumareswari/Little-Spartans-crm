import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
});

const kkNagar = { name: 'KK Nagar', address: '#1063, Munusamy Salai, K.K. Nagar, Chennai 600078', venueType: 'INDOOR' };

async function as(role: RoleName) {
  return { cookie: await loginAs(ctx, role), origin: WEB_ORIGIN };
}

describe('RBAC on /api/v1/centers (server-side, LLD §5)', () => {
  it.each<[RoleName, number]>([
    ['ADMIN', 201],
    ['SUPER_COACH', 403],
    ['COACH', 403],
    ['PARENT', 403],
  ])('%s creating a centre → %i', async (role, expected) => {
    const res = await ctx.app.inject({ method: 'POST', url: '/api/v1/centers', headers: await as(role), payload: kkNagar });
    expect(res.statusCode).toBe(expected);
  });

  it.each<RoleName>(['ADMIN', 'SUPER_COACH', 'COACH', 'PARENT'])('%s can read centres', async (role) => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/v1/centers', headers: await as(role) });
    expect(res.statusCode).toBe(200);
  });

  it('anonymous users cannot read centres', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/v1/centers' });
    expect(res.statusCode).toBe(401);
  });
});

describe('centre lifecycle', () => {
  it('create → list → update → delete with confirmation, all audited', async () => {
    const headers = await as('ADMIN');

    const created = await ctx.app.inject({ method: 'POST', url: '/api/v1/centers', headers, payload: kkNagar });
    expect(created.statusCode).toBe(201);
    const id = created.json().id;
    expect(created.json()).toMatchObject({ name: 'KK Nagar', status: 'ACTIVE', geoLat: null });

    const list = await ctx.app.inject({ method: 'GET', url: '/api/v1/centers?limit=10', headers });
    expect(list.json()).toMatchObject({ total: 1, page: 1, limit: 10 });

    const updated = await ctx.app.inject({
      method: 'PATCH', url: `/api/v1/centers/${id}`, headers, payload: { venueType: 'MIXED', geoLat: 13.0389 },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ venueType: 'MIXED', geoLat: 13.0389 });

    const noConfirm = await ctx.app.inject({ method: 'DELETE', url: `/api/v1/centers/${id}`, headers, payload: {} });
    expect(noConfirm.statusCode).toBe(400);

    const deleted = await ctx.app.inject({
      method: 'DELETE', url: `/api/v1/centers/${id}`, headers, payload: { confirm: true, reason: 'Venue closed' },
    });
    expect(deleted.statusCode).toBe(204);

    const gone = await ctx.app.inject({ method: 'GET', url: `/api/v1/centers/${id}`, headers });
    expect(gone.statusCode).toBe(404);

    const audit = await ctx.prisma.auditLog.findMany({ where: { entityType: 'center' }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => a.action)).toEqual(['center.create', 'center.update', 'center.delete']);
    expect(audit[2]).toMatchObject({ reason: 'Venue closed', actorRole: 'ADMIN' });
    expect(audit[1]!.before).toMatchObject({ venueType: 'INDOOR' });

    // The name is free again after a soft delete.
    const again = await ctx.app.inject({ method: 'POST', url: '/api/v1/centers', headers, payload: kkNagar });
    expect(again.statusCode).toBe(201);
  });

  it('rejects duplicate names (case-insensitive) with 409', async () => {
    const headers = await as('ADMIN');
    await ctx.app.inject({ method: 'POST', url: '/api/v1/centers', headers, payload: kkNagar });
    const dup = await ctx.app.inject({ method: 'POST', url: '/api/v1/centers', headers, payload: { ...kkNagar, name: 'kk nagar' } });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().code).toBe('CONFLICT');
  });

  it('returns 404 for unknown ids and 400 for malformed ids', async () => {
    const headers = await as('ADMIN');
    const missing = await ctx.app.inject({ method: 'GET', url: '/api/v1/centers/0190a1b2-0000-7000-8000-000000000000', headers });
    expect(missing.statusCode).toBe(404);
    const malformed = await ctx.app.inject({ method: 'GET', url: '/api/v1/centers/abc', headers });
    expect(malformed.statusCode).toBe(400);
  });
});

describe('/api/v1/programs', () => {
  const graspers = { name: 'Multi-Sports Graspers', family: 'MULTI_SPORTS', minAgeMonths: 18, maxAgeMonths: 30 };

  it('enforces the age band rule (422) and filters by child age', async () => {
    const headers = await as('ADMIN');

    const bad = await ctx.app.inject({ method: 'POST', url: '/api/v1/programs', headers, payload: { ...graspers, maxAgeMonths: 12 } });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().code).toBe('INVALID_AGE_BAND');

    await ctx.app.inject({ method: 'POST', url: '/api/v1/programs', headers, payload: graspers });
    await ctx.app.inject({
      method: 'POST', url: '/api/v1/programs', headers,
      payload: { name: 'Multi-Sports Movers', family: 'MULTI_SPORTS', minAgeMonths: 30, maxAgeMonths: 42 },
    });

    const forTwoYearOld = await ctx.app.inject({ method: 'GET', url: '/api/v1/programs?ageMonths=24', headers });
    expect(forTwoYearOld.json().items.map((p: { name: string }) => p.name)).toEqual(['Multi-Sports Graspers']);

    const boundary = await ctx.app.inject({ method: 'GET', url: '/api/v1/programs?ageMonths=30', headers });
    expect(boundary.json().items.map((p: { name: string }) => p.name)).toEqual(['Multi-Sports Movers']);
  });

  it('coaches can read programs but not change them', async () => {
    const coach = await as('COACH');
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/programs', headers: coach })).statusCode).toBe(200);
    expect((await ctx.app.inject({ method: 'POST', url: '/api/v1/programs', headers: coach, payload: graspers })).statusCode).toBe(403);
  });
});
