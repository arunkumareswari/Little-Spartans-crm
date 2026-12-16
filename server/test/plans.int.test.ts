import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { FakeClock } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

// "Now" = Tue 1 Dec 2026, 10:00 IST.
const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext({}, { clock });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
});

const as = async (role: RoleName) => ({ cookie: await loginAs(ctx, role), origin: WEB_ORIGIN });
const api = (method: 'GET' | 'POST' | 'PATCH', url: string, headers: Record<string, string>, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1/membership-plans${url}`, headers, ...(payload ? { payload } : {}) });

const monthly = { name: 'Monthly Plan', priceInr: 3000, durationMonths: 1, registrationFeeInr: 1000, reportCardFeeInr: 1000, breakFeeInr: null };

describe('membership plans', () => {
  it('only the Admin writes; every signed-in role reads; strangers are refused', async () => {
    for (const role of ['SUPER_COACH', 'COACH', 'PARENT'] as const) {
      expect((await api('POST', '', await as(role), monthly)).statusCode).toBe(403);
      expect((await api('GET', '', await as(role))).statusCode).toBe(200);
    }
    expect((await api('GET', '', { origin: WEB_ORIGIN })).statusCode).toBe(401);
    const created = await api('POST', '', await as('ADMIN'), monthly);
    expect(created.statusCode, created.body).toBe(201);
    expect(created.json()).toMatchObject({ name: 'Monthly Plan', priceInr: 3000, status: 'ACTIVE', breakFeeInr: null, jerseyFeeInr: null });
    expect(await ctx.prisma.auditLog.count({ where: { action: 'plan.create' } })).toBe(1);
  });

  it('a jersey price is stored and changing it needs a reason like any price', async () => {
    const admin = await as('ADMIN');
    const { id } = (await api('POST', '', admin, { ...monthly, jerseyFeeInr: 800 })).json();
    expect((await api('GET', `/${id}`, admin)).json()).toMatchObject({ jerseyFeeInr: 800 });
    expect((await api('PATCH', `/${id}`, admin, { jerseyFeeInr: 900 })).statusCode).toBe(422);
    expect((await api('PATCH', `/${id}`, admin, { jerseyFeeInr: 900, confirm: true, reason: 'New supplier price' })).json()).toMatchObject({ jerseyFeeInr: 900 });
  });

  it('refuses a second plan with the same name (any letter case)', async () => {
    const admin = await as('ADMIN');
    await api('POST', '', admin, monthly);
    expect((await api('POST', '', admin, { ...monthly, name: 'monthly plan' })).statusCode).toBe(409);
  });

  it('a price change needs a reason and is audited with before and after; a note edit does not', async () => {
    const admin = await as('ADMIN');
    const { id } = (await api('POST', '', admin, monthly)).json();
    const noReason = await api('PATCH', `/${id}`, admin, { priceInr: 3500 });
    expect(noReason.statusCode).toBe(422);
    expect(noReason.json()).toMatchObject({ code: 'REASON_REQUIRED' });
    const ok = await api('PATCH', `/${id}`, admin, { priceInr: 3500, confirm: true, reason: 'Yearly price revision' });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json()).toMatchObject({ priceInr: 3500 });
    expect((await api('PATCH', `/${id}`, admin, { notes: 'Walk-in only' })).statusCode).toBe(200);
    const log = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'plan.update', reason: 'Yearly price revision' } });
    expect(log.before).toMatchObject({ priceInr: 3000 });
    expect(log.after).toMatchObject({ priceInr: 3500 });
  });

  it('a payment window rule needs months; archive and activate need a reason and keep the plan', async () => {
    const admin = await as('ADMIN');
    expect((await api('POST', '', admin, { ...monthly, name: 'Half', windowEnforced: true })).statusCode).toBe(422);
    const half = await api('POST', '', admin, { ...monthly, name: 'Half', durationMonths: 7, paymentWindowMonths: [10], windowEnforced: true });
    expect(half.statusCode, half.body).toBe(201);
    const { id } = half.json();
    expect((await api('POST', `/${id}/archive`, admin, {})).statusCode).toBe(400);
    const archived = await api('POST', `/${id}/archive`, admin, { confirm: true, reason: 'Not offered this year' });
    expect(archived.json()).toMatchObject({ status: 'INACTIVE' });
    expect((await api('GET', '?status=ACTIVE', admin)).json().items).toHaveLength(0);
    expect((await api('GET', '', admin)).json().items).toHaveLength(1);
    expect((await api('POST', `/${id}/activate`, admin, { confirm: true, reason: 'Back on sale' })).json()).toMatchObject({ status: 'ACTIVE' });
  });
});
