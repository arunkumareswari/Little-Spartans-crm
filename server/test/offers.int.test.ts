import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { discountedPriceInr } from '../src/modules/offers/offer.service.js';
import { FakeClock } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

// "Now" = Tue 1 Dec 2026, 10:00 IST.
const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
let ctx: TestContext;
let monthly: string;
let annual: string;

beforeAll(async () => {
  ctx = await createTestContext({}, { clock });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  const make = (name: string, priceInr: number, durationMonths: number) =>
    ctx.prisma.membershipPlan.create({ data: { name, priceInr, durationMonths, registrationFeeInr: 1000 } }).then((p) => p.id);
  monthly = await make('Monthly Plan', 3000, 1);
  annual = await make('Annual Plan', 18000, 10);
});

const as = async (role: RoleName) => ({ cookie: await loginAs(ctx, role), origin: WEB_ORIGIN });
const api = (method: 'GET' | 'POST' | 'PATCH', url: string, headers: Record<string, string>, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1/offers${url}`, headers, ...(payload ? { payload } : {}) });

const festival = () => ({ name: 'Diwali 2026', discountType: 'PERCENT', discountValue: 10, startsOn: '2026-12-01', endsOn: '2026-12-31', planIds: [monthly, annual] });

describe('offers', () => {
  it('only the Admin writes; every signed-in role reads; the offer points at plans and leaves their price alone', async () => {
    for (const role of ['SUPER_COACH', 'COACH', 'PARENT'] as const) {
      expect((await api('POST', '', await as(role), festival())).statusCode).toBe(403);
      expect((await api('GET', '', await as(role))).statusCode).toBe(200);
    }
    const res = await api('POST', '', await as('ADMIN'), { ...festival(), promoCode: 'diwali26' });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toMatchObject({ name: 'Diwali 2026', state: 'RUNNING', status: 'ACTIVE', promoCode: 'DIWALI26', allPlans: false });
    expect(res.json().planIds.sort()).toEqual([monthly, annual].sort());
    expect(await ctx.prisma.membershipPlan.findUniqueOrThrow({ where: { id: monthly } })).toMatchObject({ priceInr: 3000 });
    expect(await ctx.prisma.auditLog.count({ where: { action: 'offer.create' } })).toBe(1);
  });

  it('shows UPCOMING before the start, RUNNING inside the dates, ENDED after, ARCHIVED when archived (IST today)', async () => {
    const admin = await as('ADMIN');
    const soon = (await api('POST', '', admin, { ...festival(), name: 'Soon', startsOn: '2026-12-10', endsOn: null })).json();
    expect(soon.state).toBe('UPCOMING');
    const old = (await api('POST', '', admin, { ...festival(), name: 'Old', startsOn: '2026-10-01', endsOn: '2026-11-15' })).json();
    expect(old.state).toBe('ENDED');
    const archived = await api('POST', `/${soon.id}/archive`, admin, {}); // stop: no reason needed
    expect(archived.json()).toMatchObject({ state: 'ARCHIVED', status: 'INACTIVE' });
    expect((await api('POST', `/${soon.id}/archive`, admin, {})).statusCode).toBe(409); // already stopped
  });

  it('checks the rules: dates, percent, plans, duplicate name and promo code', async () => {
    const admin = await as('ADMIN');
    expect((await api('POST', '', admin, { ...festival(), endsOn: '2026-11-01' })).json()).toMatchObject({ code: 'OFFER_DATES' });
    expect((await api('POST', '', admin, { ...festival(), discountValue: 150 })).json()).toMatchObject({ code: 'OFFER_PERCENT' });
    expect((await api('POST', '', admin, { ...festival(), planIds: [] })).json()).toMatchObject({ code: 'OFFER_NEEDS_PLANS' });
    expect((await api('POST', '', admin, { ...festival(), planIds: ['018f0000-0000-7000-8000-000000000000'] })).json()).toMatchObject({ code: 'OFFER_UNKNOWN_PLAN' });
    expect((await api('POST', '', admin, { ...festival(), allPlans: true, planIds: [], discountType: 'FLAT', discountValue: 500, promoCode: 'FEST500' })).statusCode).toBe(201);
    expect((await api('POST', '', admin, { ...festival(), name: 'Pongal', allPlans: true })).statusCode).toBe(201);
    expect((await api('POST', '', admin, { ...festival(), name: 'Other', allPlans: true, promoCode: 'fest500' })).statusCode).toBe(409);
    expect((await api('POST', '', admin, { ...festival(), name: 'diwali 2026' })).statusCode).toBe(409);
  });

  it('changing the discount needs a reason and is audited; plans and dates can change freely', async () => {
    const admin = await as('ADMIN');
    const { id } = (await api('POST', '', admin, festival())).json();
    const noReason = await api('PATCH', `/${id}`, admin, { discountValue: 20 });
    expect(noReason.statusCode).toBe(422);
    expect(noReason.json()).toMatchObject({ code: 'REASON_REQUIRED' });
    expect((await api('PATCH', `/${id}`, admin, { discountValue: 20, confirm: true, reason: 'Bigger festival push' })).json()).toMatchObject({ discountValue: 20 });
    const moved = await api('PATCH', `/${id}`, admin, { endsOn: '2027-01-10', planIds: [monthly] });
    expect(moved.statusCode, moved.body).toBe(200);
    expect(moved.json()).toMatchObject({ endsOn: '2027-01-10', planIds: [monthly] });
    const log = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'offer.update', reason: 'Bigger festival push' } });
    expect(log.before).toMatchObject({ discountValue: 10 });
    expect(log.after).toMatchObject({ discountValue: 20 });
  });
});

describe('discountedPriceInr', () => {
  it('takes a percentage or a flat amount off and never goes below zero', () => {
    expect(discountedPriceInr({ discountType: 'PERCENT', discountValue: 15 }, 18000)).toBe(15300);
    expect(discountedPriceInr({ discountType: 'FLAT', discountValue: 500 }, 3000)).toBe(2500);
    expect(discountedPriceInr({ discountType: 'FLAT', discountValue: 5000 }, 3000)).toBe(0);
  });

  it('stats: enquiries in the offer days (up to today) and the kids enrolled with it, per program; Admin only', async () => {
    const admin = await as('ADMIN');
    const offerId = (await api('POST', '', admin, festival())).json().id;
    const movers = (await ctx.prisma.program.create({ data: { name: 'Movers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60 } })).id;
    let n = 0;
    const lead = (at: string, programInterestId: string | null) => ctx.prisma.lead.create({
      data: { code: `LD-${++n}`, source: 'PHONE', parentName: 'Parent', phoneE164: `+9198400000${n}`, lastResponseAt: new Date(at), createdAt: new Date(at), programInterestId },
    });
    await lead('2026-11-30T12:00:00Z', movers); // 30 Nov, before the offer
    await lead('2026-12-01T02:00:00Z', movers); // 1 Dec 07:30 IST
    await lead('2026-12-01T03:00:00Z', null);
    await lead('2026-12-01T19:00:00Z', movers); // 2 Dec 00:30 IST: after today
    const kid = async (code: string) => (await ctx.prisma.child.create({ data: { code, firstName: code, dob: new Date('2022-01-01') } })).id;
    const [a, b] = [await kid('LS-KID-26001'), await kid('LS-KID-26002')];
    const createdBy = (await ctx.prisma.user.findFirstOrThrow()).id;
    const pay = (childId: string, discountInr: number, status: 'PAID' | 'VOID' = 'PAID', offer: string | null = offerId) => ctx.prisma.payment.create({
      data: { receiptNo: `R-${++n}`, childId, programId: movers, programName: 'Movers', offerId: offer, periodFrom: new Date('2026-12-01'), periodTo: new Date('2026-12-01'),
        amountInr: 2700, discountInr, method: 'UPI', paidOn: new Date('2026-12-01'), status, createdBy },
    });
    await pay(a, 300);
    await pay(a, 300); // the same kid again: one kid
    await pay(b, 300, 'VOID');
    await pay(b, 0, 'PAID', null); // paid without the offer

    expect((await api('GET', '/stats', await as('SUPER_COACH'))).statusCode).toBe(403);
    const res = await api('GET', '/stats', admin);
    expect(res.statusCode, res.body).toBe(200);
    const stats = res.json().items.find((x: { offerId: string }) => x.offerId === offerId);
    expect(stats).toMatchObject({ enquiries: 2, enrolled: 1, discountInr: 600 });
    expect(stats.byProgram).toEqual([
      { programName: 'Movers', enquiries: 1, enrolled: 1, discountInr: 600 },
      { programName: 'No program', enquiries: 1, enrolled: 0, discountInr: 0 },
    ]);
  });
});
