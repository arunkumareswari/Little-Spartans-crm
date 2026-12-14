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

  it('a centre runs after-school classes by default and can run school programs too', async () => {
    const headers = await as('ADMIN');
    const created = await ctx.app.inject({ method: 'POST', url: '/api/v1/centers', headers, payload: kkNagar });
    expect(created.json().programTypes).toEqual(['AFTER_SCHOOL']);
    const id = created.json().id;
    const both = await ctx.app.inject({ method: 'PATCH', url: `/api/v1/centers/${id}`, headers, payload: { programTypes: ['AFTER_SCHOOL', 'SCHOOL'] } });
    expect(both.statusCode).toBe(200);
    expect(both.json().programTypes).toEqual(['AFTER_SCHOOL', 'SCHOOL']);
    expect((await ctx.app.inject({ method: 'PATCH', url: `/api/v1/centers/${id}`, headers, payload: { programTypes: [] } })).statusCode).toBe(400);
    expect((await ctx.app.inject({ method: 'PATCH', url: `/api/v1/centers/${id}`, headers, payload: { programTypes: ['GYM'] } })).statusCode).toBe(400);
    const audit = await ctx.prisma.auditLog.findMany({ where: { entityType: 'center', action: 'center.update' } });
    expect(audit[0]!.before).toMatchObject({ programTypes: ['AFTER_SCHOOL'] });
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

describe('fields of the Sports Programs and Academy Locations screens', () => {
  it('stores them, and takes a cover image bigger than the normal body limit', async () => {
    const headers = await as('ADMIN');
    const centre = await ctx.app.inject({
      method: 'POST', url: '/api/v1/centers', headers, payload: { name: 'Anna Nagar', address: '', city: 'Chennai', courts: ['Court 1', 'Turf'] },
    });
    expect(centre.statusCode).toBe(201);
    expect(centre.json()).toMatchObject({ city: 'Chennai', courts: ['Court 1', 'Turf'], address: '' });

    const coverImage = `data:image/png;base64,${'A'.repeat(1_500_000)}`;
    const program = await ctx.app.inject({
      method: 'POST', url: '/api/v1/programs', headers,
      payload: {
        name: 'Football Basics', family: 'MULTI_SPORTS', minAgeMonths: 60, maxAgeMonths: 120, category: 'Football', skillLevel: 'Beginner',
        programType: 'Ongoing Term', durationLabel: '60 mins / session', ageLabel: '5-10 yrs', highlights: ['Drills'], objectives: ['Balance'],
        centerIds: [centre.json().id], coverImage,
      },
    });
    expect(program.statusCode).toBe(201);
    expect(program.json()).toMatchObject({ category: 'Football', highlights: ['Drills'], centerIds: [centre.json().id] });

    const bad = await ctx.app.inject({
      method: 'PATCH', url: `/api/v1/programs/${program.json().id}`, headers, payload: { coverImage: 'https://example.com/a.png' },
    });
    expect(bad.statusCode).toBe(400);
  });
});

describe('Center Management and Academic Calendar fields', () => {
  it('stores code, timings and capacity, and refuses a repeated code', async () => {
    const headers = await as('ADMIN');
    const payload = { name: 'Velachery', address: '', code: 'LS-VEL', state: 'Tamil Nadu', pinCode: '600042', operatingDays: 'Mon - Sat', operatingHours: '6 AM - 8 PM', capacity: 120 };
    const first = await ctx.app.inject({ method: 'POST', url: '/api/v1/centers', headers, payload });
    expect(first.statusCode, first.body).toBe(201);
    expect(first.json()).toMatchObject({ code: 'LS-VEL', pinCode: '600042', capacity: 120 });
    const again = await ctx.app.inject({ method: 'POST', url: '/api/v1/centers', headers, payload: { ...payload, name: 'Velachery 2' } });
    expect(again.statusCode, again.body).toBe(409);
  });

  it('keeps the academic year (admin writes, others read) and a holiday category', async () => {
    const url = '/api/v1/settings/academic-year';
    const admin = await as('ADMIN');
    const coach = await as('COACH');
    expect((await ctx.app.inject({ method: 'PUT', url, headers: coach, payload: { academicYear: '2026-2027' } })).statusCode).toBe(403);
    expect((await ctx.app.inject({ method: 'PUT', url, headers: admin, payload: { academicYear: '2026-2029' } })).statusCode).toBe(422);
    expect((await ctx.app.inject({ method: 'PUT', url, headers: admin, payload: { academicYear: '2026-2027' } })).statusCode).toBe(200);
    expect((await ctx.app.inject({ method: 'GET', url, headers: coach })).json()).toEqual({ academicYear: '2026-2027' });
    expect((await ctx.app.inject({ method: 'GET', url })).statusCode).toBe(401);

    const holiday = await ctx.app.inject({
      method: 'POST', url: '/api/v1/holidays', headers: admin,
      payload: { scope: 'GLOBAL', dateFrom: '2099-01-26', dateTo: '2099-01-26', reason: 'PUBLIC', note: 'Republic Day', category: 'National Holiday' },
    });
    expect(holiday.statusCode, holiday.body).toBe(201);
    expect(holiday.json().holiday).toMatchObject({ note: 'Republic Day', category: 'National Holiday' });
  });
});

describe('recent activity for the dashboard', () => {
  it('lists the newest changes for the Admin and Super Coach, never the changed values', async () => {
    const url = '/api/v1/settings/recent-activity';
    const admin = await as('ADMIN');
    await ctx.app.inject({ method: 'PUT', url: '/api/v1/settings/academic-year', headers: admin, payload: { academicYear: '2027-2028' } });
    const items = (await ctx.app.inject({ method: 'GET', url, headers: admin })).json().items;
    expect(items[0]).toMatchObject({ action: 'settings.academic_year' });
    expect(Object.keys(items[0]).sort()).toEqual(['action', 'actorName', 'createdAt', 'id']);
    for (const role of ['COACH', 'PARENT'] as const) {
      expect((await ctx.app.inject({ method: 'GET', url, headers: await as(role) })).statusCode, role).toBe(403);
    }
    expect((await ctx.app.inject({ method: 'GET', url })).statusCode).toBe(401);
  });
});
