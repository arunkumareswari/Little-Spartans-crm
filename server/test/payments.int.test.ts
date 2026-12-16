import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { financialYear } from '../src/modules/payments/payment.service.js';
import { FakeClock } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
let ctx: TestContext;
let childId: string;
let programId: string;
let planId: string;

beforeAll(async () => {
  ctx = await createTestContext({}, { clock });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  childId = (await ctx.prisma.child.create({ data: { code: 'LS-KID-26001', firstName: 'Aarav', dob: new Date('2022-01-01') } })).id;
  programId = (await ctx.prisma.program.create({ data: { name: 'Movers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60 } })).id;
  planId = (await ctx.prisma.membershipPlan.create({ data: { name: 'Monthly Plan', priceInr: 3000, durationMonths: 1, registrationFeeInr: 1000 } })).id;
});

const as = async (role: RoleName) => ({ cookie: await loginAs(ctx, role), origin: WEB_ORIGIN });
const api = (method: 'GET' | 'POST', url: string, headers: Record<string, string>, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1/payments${url}`, headers, ...(payload ? { payload } : {}) });
const body = () => ({ childId, programId, planId, periodFrom: '2026-12', periodTo: '2026-12', amountInr: 3000, method: 'UPI', reference: 'UTR123', paidOn: '2026-12-01' });

describe('payments', () => {
  it('only the Admin reads or records; a receipt number is issued; plan and program names are saved with it', async () => {
    for (const role of ['SUPER_COACH', 'COACH', 'PARENT'] as const) {
      expect((await api('POST', '', await as(role), body())).statusCode).toBe(403);
      expect((await api('GET', '', await as(role))).statusCode).toBe(403);
    }
    const admin = await as('ADMIN');
    const res = await api('POST', '', admin, body());
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toMatchObject({ receiptNo: 'LS-RCPT-2627-0001', childCode: 'LS-KID-26001', childName: 'Aarav', programName: 'Movers', planName: 'Monthly Plan', status: 'PAID', method: 'UPI' });
    expect((await api('POST', '', admin, body())).json().receiptNo).toBe('LS-RCPT-2627-0002');
    expect(await ctx.prisma.auditLog.count({ where: { action: 'payment.create' } })).toBe(2);
  });

  it('lists with filters and totals the money collected, leaving out voided payments', async () => {
    const admin = await as('ADMIN');
    const first = (await api('POST', '', admin, body())).json();
    await api('POST', '', admin, { ...body(), method: 'CASH', amountInr: 2000, paidOn: '2026-11-05', periodFrom: '2026-11', periodTo: '2026-11' });
    expect((await api('GET', '', admin)).json()).toMatchObject({ total: 2, collectedInr: 5000 });
    expect((await api('GET', '?month=2026-12', admin)).json()).toMatchObject({ total: 1, collectedInr: 3000 });
    expect((await api('GET', '?method=CASH', admin)).json()).toMatchObject({ total: 1, collectedInr: 2000 });
    expect((await api('GET', `?childId=${childId}&q=aar`, admin)).json().total).toBe(2);
    const voided = await api('POST', `/${first.id}/void`, admin, { confirm: true, reason: 'Entered for the wrong kid' });
    expect(voided.json()).toMatchObject({ status: 'VOID', voidReason: 'Entered for the wrong kid' });
    expect((await api('GET', '', admin)).json()).toMatchObject({ total: 2, collectedInr: 2000 });
    expect((await api('POST', `/${first.id}/void`, admin, { confirm: true, reason: 'Again' })).statusCode).toBe(409);
  });

  it('summarises: collected vs last month, estimated outstanding and collection rate, renewals and overdue kids', async () => {
    const admin = await as('ADMIN');
    const center = await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: 'x' } });
    const batch = await ctx.prisma.batch.create({ data: { name: 'Evening', programId, centerId: center.id, daysOfWeek: [2], startTime: '17:00', endTime: '18:00', capacity: 10, validFrom: new Date('2026-09-01') } });
    const enrol = async (cid: string, start: string, end: string) =>
      ctx.prisma.enrolment.create({ data: { childId: cid, batchId: batch.id, programId, startDate: new Date(start), firstSessionDate: new Date(start), baseEndDate: new Date(end), endDate: new Date(end), sessionsTotal: 24, activatedBy: cid } });
    const diya = (await ctx.prisma.child.create({ data: { code: 'LS-KID-26002', firstName: 'Diya', dob: new Date('2022-01-01') } })).id;
    await enrol(childId, '2026-09-01', '2027-03-31'); // Aarav
    await enrol(diya, '2026-11-01', '2027-03-31'); // Diya, never paid
    const summary = async (month = '') => (await api('GET', `/summary${month ? `?month=${month}` : ''}`, admin)).json();

    // Aarav: a quarterly plan, Sep to Nov, Rs 7,500 (Rs 2,500 a month). Diya never paid: the Monthly Plan rate.
    await api('POST', '', admin, { ...body(), amountInr: 7500, periodFrom: '2026-09', periodTo: '2026-11', paidOn: '2026-09-02', method: 'CASH' });
    let s = await summary();
    expect(s).toMatchObject({ month: '2026-12', collectedInr: 0, previousInr: 0, enrolledKids: 2, expectedInr: 5500, outstandingInr: 5500, renewals: [] });
    expect(s.notPaid.map((k: { name: string; estMonthlyInr: number }) => [k.name, k.estMonthlyInr])).toEqual([['Aarav', 2500], ['Diya', 3000]]);
    // Today is 1 Dec: Aarav's months ended 30 Nov (1 day), Diya has owed since 1 Nov (30 days).
    expect(s.overdue).toEqual([expect.objectContaining({ name: 'Diya', daysOverdue: 30, paidUntil: null })]);

    // Aarav renews today for Dec to Feb, with Rs 500 off.
    await api('POST', '', admin, { ...body(), amountInr: 7000, discountInr: 500, periodFrom: '2026-12', periodTo: '2027-02' });
    s = await summary();
    expect(s).toMatchObject({ collectedInr: 7000, todayInr: 7000, todayCount: 1, expectedInr: 5500, outstandingInr: 3000, notPaid: [{ name: 'Diya' }], renewals: [] });
    expect(s.byMethod).toEqual([{ method: 'UPI', amountInr: 7000, count: 1 }]);
    expect(await summary('2026-09')).toMatchObject({ collectedInr: 7500, cashInr: 7500, onlineInr: 0 });
    expect(await summary('2026-10')).toMatchObject({ collectedInr: 0, previousInr: 7500 });

    // Monthly payment for Diya, Dec only: her month ends 31 Dec, inside the next 30 days.
    await api('POST', '', admin, { ...body(), childId: diya, amountInr: 3000, periodFrom: '2026-12', periodTo: '2026-12' });
    s = await summary();
    expect(s).toMatchObject({ outstandingInr: 0, notPaid: [], overdue: [] });
    expect(s.renewals).toEqual([expect.objectContaining({ name: 'Diya', paidUntil: '2026-12-31', estMonthlyInr: 3000 })]);
    expect((await api('GET', '/summary', await as('COACH'))).statusCode).toBe(403);
  });

  it('checks the kid, the months and the amount', async () => {
    const admin = await as('ADMIN');
    expect((await api('POST', '', admin, { ...body(), periodFrom: '2026-12', periodTo: '2026-10' })).json()).toMatchObject({ code: 'PAYMENT_PERIOD' });
    expect((await api('POST', '', admin, { ...body(), childId: '018f0000-0000-7000-8000-000000000000' })).statusCode).toBe(404);
    expect((await api('POST', '', admin, { ...body(), amountInr: 0 })).statusCode).toBe(400);
  });
});

describe('financialYear', () => {
  it('runs April to March', () => {
    expect(financialYear('2026-12-01')).toBe('2627');
    expect(financialYear('2027-03-31')).toBe('2627');
    expect(financialYear('2027-04-01')).toBe('2728');
    expect(financialYear('2026-01-15')).toBe('2526');
  });
});
