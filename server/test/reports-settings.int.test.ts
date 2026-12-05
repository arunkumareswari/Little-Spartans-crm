import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { safeCell } from '../src/modules/reports/reports.service.js';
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

const as = async (role: RoleName) => ({ cookie: await loginAs(ctx, role), origin: WEB_ORIGIN });
const api = (method: 'GET' | 'PUT', url: string, headers: Record<string, string>, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers, ...(payload ? { payload } : {}) });

describe('analytics and data export', () => {
  it('EX-01: counts what is there and records each export', async () => {
    const admin = await as('ADMIN');
    await ctx.prisma.lead.create({ data: { code: 'LD-1', source: 'WALK_IN', parentName: '=HYPERLINK("x")', phoneE164: '+919876543210', lastResponseAt: new Date() } });
    const summary = (await api('GET', '/analytics/summary', admin)).json();
    expect(summary.leads).toEqual({ total: 1, converted: 0, bySource: [{ source: 'WALK_IN', count: 1 }] });
    expect(summary.children).toEqual({ total: 0, enrolled: 0 });
    for (const entity of ['students', 'parents', 'coaches', 'enquiries', 'demos', 'attendance']) {
      const res = await api('GET', `/exports/${entity}?from=2020-01-01&to=2099-12-31`, admin);
      expect(res.statusCode, `${entity} ${res.body}`).toBe(200);
    }
    const [row] = (await api('GET', '/exports/enquiries', admin)).json().items;
    expect(row).toMatchObject({ ParentName: `'=HYPERLINK("x")`, Phone: '+919876543210' });
    expect(await ctx.prisma.auditLog.count({ where: { action: 'data.export' } })).toBe(7);
  });

  it('EX-02: text that would run as a formula is kept as text', () => {
    expect(['=1+1', '@x', '+cmd', '-2+3'].map(safeCell)).toEqual(["'=1+1", "'@x", "'+cmd", "'-2+3"]);
    expect(['+919876543210', 'Arun', ''].map(safeCell)).toEqual(['+919876543210', 'Arun', '']);
  });

  it('coaches, parents and anonymous users get nothing', async () => {
    for (const url of ['/analytics/summary', '/exports/students']) {
      for (const role of ['COACH', 'PARENT'] as const) expect((await api('GET', url, await as(role))).statusCode, `${role} ${url}`).toBe(403);
      expect((await api('GET', url, {})).statusCode).toBe(401);
    }
    expect((await api('GET', '/exports/students', await as('SUPER_COACH'))).statusCode).toBe(403);
  });
});

describe('academy profile and brand colours', () => {
  const profile = { name: 'Little Spartans', tagline: '', phone: '+91 90000 00000', email: 'office@test.local', website: '' };
  const colors = { warmCream: '#FFF4E8', spartanOrange: '#F4510B', navyBlue: '#172B50', pureWhite: '#FFFFFF' };

  it('the Admin saves, everyone signed in reads, others cannot change', async () => {
    const admin = await as('ADMIN');
    expect((await api('GET', '/settings/academy-profile', admin)).json()).toEqual({ profile: null });
    expect((await api('PUT', '/settings/academy-profile', admin, profile)).statusCode).toBe(204);
    expect((await api('PUT', '/settings/brand-palette', admin, { colors, note: 'Season colours' })).statusCode).toBe(204);
    const coach = await as('COACH');
    expect((await api('GET', '/settings/academy-profile', coach)).json()).toEqual({ profile });
    expect((await api('GET', '/settings/brand-palette', coach)).json()).toEqual({ colors });
    expect((await api('PUT', '/settings/academy-profile', coach, profile)).statusCode).toBe(403);
    expect((await api('PUT', '/settings/brand-palette', coach, { colors })).statusCode).toBe(403);
    expect((await api('GET', '/settings/brand-palette', {})).statusCode).toBe(401);
    expect((await api('PUT', '/settings/brand-palette', admin, { colors: { ...colors, navyBlue: 'blue' } })).statusCode).toBe(400);
    expect((await api('PUT', '/settings/brand-palette', admin, { colors: null })).statusCode).toBe(204);
    expect((await api('GET', '/settings/brand-palette', admin)).json()).toEqual({ colors: null });
    expect(await ctx.prisma.auditLog.count({ where: { action: { in: ['settings.academy_profile', 'settings.brand_palette'] } } })).toBe(3);
  });
});
