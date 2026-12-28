import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { financialYear } from '../src/modules/payments/payment.service.js';
import { FakeClock, MemoryFileStore } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
const files = new MemoryFileStore();
let ctx: TestContext;
let childId: string;
let programId: string;
let planId: string;
let batchId: string;

beforeAll(async () => {
  ctx = await createTestContext({}, { clock, fileStore: files });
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
  batchId = await batchAt('KK Nagar');
  await enrol(childId, batchId, '2026-09-01', '2027-03-31');
});

async function batchAt(name: string): Promise<string> {
  const center = await ctx.prisma.center.create({ data: { name, address: 'x' } });
  return (await ctx.prisma.batch.create({ data: { name: `Evening ${name}`, programId, centerId: center.id, daysOfWeek: [2], startTime: '17:00', endTime: '18:00', capacity: 10, validFrom: new Date('2026-09-01') } })).id;
}
const enrol = (cid: string, batch: string, start: string, end: string) =>
  ctx.prisma.enrolment.create({ data: { childId: cid, batchId: batch, programId, startDate: new Date(start), firstSessionDate: new Date(start), baseEndDate: new Date(end), endDate: new Date(end), sessionsTotal: 24, activatedBy: cid } });

const as = async (role: RoleName) => ({ cookie: await loginAs(ctx, role), origin: WEB_ORIGIN });
const api = (method: 'GET' | 'POST' | 'PATCH', url: string, headers: Record<string, string>, payload?: object) =>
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
    const diya = (await ctx.prisma.child.create({ data: { code: 'LS-KID-26002', firstName: 'Diya', dob: new Date('2022-01-01') } })).id;
    await enrol(diya, batchId, '2026-11-01', '2027-03-31'); // Diya, never paid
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

    // Plans to renew: by the plan's end date, soon or just ended, until a later term exists.
    expect(s.planRenewals).toEqual([]);
    const [kabir, meera] = await Promise.all(['Kabir', 'Meera'].map(async (firstName, i) => (await ctx.prisma.child.create({ data: { code: `LS-KID-2601${i}`, firstName, dob: new Date('2022-01-01') } })).id));
    await enrol(kabir!, batchId, '2026-09-01', '2026-11-20');
    await enrol(meera!, batchId, '2026-09-01', '2026-12-20');
    s = await summary();
    expect(s.planRenewals).toEqual([expect.objectContaining({ name: 'Kabir', endDate: '2026-11-20', ended: true }), expect.objectContaining({ name: 'Meera', endDate: '2026-12-20', ended: false })]);
    await enrol(kabir!, batchId, '2026-12-01', '2027-03-01');
    expect((await summary()).planRenewals.map((r: { name: string }) => r.name)).toEqual(['Meera']);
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

  describe('payment proof (a UPI screenshot or a scanned receipt)', () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]);
    const pdf = Buffer.from('%PDF-1.4\n% a small test file\n');
    const pngUrl = `data:image/png;base64,${png.toString('base64')}`;
    const pdfUrl = `data:application/pdf;base64,${pdf.toString('base64')}`;

    it('is saved with the payment and served back only to those who read payments', async () => {
      const admin = await as('ADMIN');
      const plain = await api('POST', '', admin, body());
      expect(plain.json().hasProof).toBe(false);
      const res = await api('POST', '', admin, { ...body(), proof: pngUrl });
      expect(res.statusCode, res.body).toBe(201);
      expect(res.json().hasProof).toBe(true);
      const served = await api('GET', `/${res.json().id}/proof`, admin);
      expect(served.statusCode).toBe(200);
      expect(served.headers['content-type']).toContain('image/png');
      expect(served.headers['cache-control']).toContain('no-store');
      expect(served.rawPayload.equals(png)).toBe(true);
      expect((await api('GET', `/${res.json().id}/proof`, await as('COACH'))).statusCode).toBe(403);
      expect((await api('GET', `/${plain.json().id}/proof`, admin)).statusCode).toBe(404);
      const listed = (await api('GET', '', admin)).json().items;
      expect(listed.filter((p: { hasProof: boolean }) => p.hasProof)).toHaveLength(1);
    });

    it('takes a PDF; refuses other files, files that only claim a type, and files over 5 MB, saving no payment', async () => {
      const admin = await as('ADMIN');
      const res = await api('POST', '', admin, { ...body(), proof: pdfUrl });
      expect(res.statusCode, res.body).toBe(201);
      expect((await api('GET', `/${res.json().id}/proof`, admin)).headers['content-type']).toContain('application/pdf');
      const fakePdf = `data:application/pdf;base64,${Buffer.from('just some text').toString('base64')}`;
      const huge = `data:application/pdf;base64,${Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(5 * 1024 * 1024)]).toString('base64')}`;
      for (const proof of ['data:image/gif;base64,R0lGODlhAQABAAAAACw=', fakePdf, huge]) {
        const bad = await api('POST', '', admin, { ...body(), proof });
        expect(bad.statusCode, proof.slice(0, 30)).toBe(422);
        expect(bad.json().code).toBe('BAD_PROOF');
      }
      expect(await ctx.prisma.payment.count()).toBe(1);
    });

    it('is added or replaced later through Edit', async () => {
      const admin = await as('ADMIN');
      const id = (await api('POST', '', admin, body())).json().id;
      const added = await api('PATCH', `/${id}`, admin, { proof: pngUrl });
      expect(added.statusCode, added.body).toBe(200);
      expect(added.json().hasProof).toBe(true);
      expect((await api('PATCH', `/${id}`, admin, { proof: pdfUrl })).statusCode).toBe(200);
      expect((await api('GET', `/${id}/proof`, admin)).headers['content-type']).toContain('application/pdf');
      const audit = await ctx.prisma.auditLog.findMany({ where: { action: 'payment.update', entityId: id }, orderBy: { createdAt: 'asc' } });
      expect(audit).toHaveLength(2);
      expect(audit[1]?.before).toMatchObject({ proofKey: expect.stringMatching(/\.png$/) });
      expect(audit[1]?.after).toMatchObject({ proofKey: expect.stringMatching(/\.pdf$/) });
    });
  });

  describe('invoices', () => {
    it('KK Nagar is billed by VADR and other locations by Active Kids, each with its own number that restarts every month', async () => {
      const admin = await as('ADMIN');
      const diya = (await ctx.prisma.child.create({ data: { code: 'LS-KID-26002', firstName: 'Diya', dob: new Date('2022-01-01') } })).id;
      await enrol(diya, await batchAt('Kilpauk'), '2026-11-01', '2027-03-31');
      const pay = async (over: object = {}) => (await api('POST', '', admin, { ...body(), ...over })).json();
      expect(await pay()).toMatchObject({ company: 'VADR', invoiceNo: '001/1226' });
      expect(await pay({ childId: diya })).toMatchObject({ company: 'ACTIVE_KIDS', invoiceNo: '001/1226', centerName: 'Kilpauk' });
      expect(await pay()).toMatchObject({ company: 'VADR', invoiceNo: '002/1226' });
      expect(await pay({ paidOn: '2026-11-30' })).toMatchObject({ company: 'VADR', invoiceNo: '001/1126' });
    });

    it('follows the location the kid moved to; a kid without a batch cannot be billed', async () => {
      const admin = await as('ADMIN');
      await enrol(childId, await batchAt('Anna Nagar'), '2027-01-01', '2027-03-31');
      expect((await api('POST', '', admin, body())).json()).toMatchObject({ company: 'VADR', centerName: 'KK Nagar' }); // for December, before the move
      expect((await api('POST', '', admin, { ...body(), periodFrom: '2027-01', periodTo: '2027-03' })).json().company).toBe('ACTIVE_KIDS');
      const none = (await ctx.prisma.child.create({ data: { code: 'LS-KID-26003', firstName: 'Zoya', dob: new Date('2022-01-01') } })).id;
      expect((await api('POST', '', admin, { ...body(), childId: none })).json().code).toBe('PAYMENT_NO_BATCH');
      expect(await ctx.prisma.payment.count()).toBe(2);
    });

    it('carries the primary parent and the registration fee, which is not part of the monthly fee', async () => {
      const admin = await as('ADMIN');
      const user = await ctx.prisma.user.create({ data: { phoneE164: '+919840000001', fullName: 'Priya' } });
      const parent = await ctx.prisma.parent.create({ data: { userId: user.id, fullName: 'Priya', phoneE164: '+919840000001', relationship: 'MOTHER' } });
      await ctx.prisma.guardianship.create({ data: { parentId: parent.id, childId, isPrimary: true } });
      const paid = (await api('POST', '', admin, { ...body(), amountInr: 4000, registrationFeeInr: 1000 })).json();
      expect(paid).toMatchObject({ parentName: 'Priya', parentPhone: '+919840000001', registrationFeeInr: 1000, amountInr: 4000 });
      expect((await api('GET', '/summary', admin)).json().expectedInr).toBe(3000);
      expect((await api('POST', '', admin, { ...body(), registrationFeeInr: 3001 })).json().code).toBe('PAYMENT_REGISTRATION');
      expect((await api('PATCH', `/${paid.id}`, admin, { amountInr: 900 })).json().code).toBe('PAYMENT_REGISTRATION');
    });

    it('an edit keeps the number; one that needs another month or company is refused', async () => {
      const admin = await as('ADMIN');
      const diya = (await ctx.prisma.child.create({ data: { code: 'LS-KID-26002', firstName: 'Diya', dob: new Date('2022-01-01') } })).id;
      await enrol(diya, await batchAt('Kilpauk'), '2026-11-01', '2027-03-31');
      const { id } = (await api('POST', '', admin, body())).json();
      expect((await api('PATCH', `/${id}`, admin, { paidOn: '2026-12-03' })).json()).toMatchObject({ invoiceNo: '001/1226', paidOn: '2026-12-03' });
      expect((await api('PATCH', `/${id}`, admin, { paidOn: '2026-11-30' })).json().code).toBe('PAYMENT_INVOICED');
      expect((await api('PATCH', `/${id}`, admin, { childId: diya })).json().code).toBe('PAYMENT_INVOICED');
    });
  });

  describe('editing a payment', () => {
    it('fills in a reference sent later; the receipt number stays', async () => {
      const admin = await as('ADMIN');
      const created = (await api('POST', '', admin, { ...body(), reference: null })).json();
      const res = await api('PATCH', `/${created.id}`, admin, { reference: 'UTR998877', notes: 'Parent sent the UTR on WhatsApp' });
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json()).toMatchObject({ receiptNo: created.receiptNo, reference: 'UTR998877', notes: 'Parent sent the UTR on WhatsApp', amountInr: 3000 });
      expect(await ctx.prisma.auditLog.count({ where: { action: 'payment.update', entityId: created.id } })).toBe(1);
    });

    it('corrects what was recorded, without a reason, keeping before and after in the audit', async () => {
      const admin = await as('ADMIN');
      const created = (await api('POST', '', admin, body())).json();
      const res = await api('PATCH', `/${created.id}`, admin, { amountInr: 2500, discountInr: 500, planId: null, reference: 'UTR000' });
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json()).toMatchObject({ amountInr: 2500, discountInr: 500, planId: null, planName: null, programName: 'Movers', reference: 'UTR000', receiptNo: created.receiptNo });
      const audit = await ctx.prisma.auditLog.findFirst({ where: { action: 'payment.update', entityId: created.id } });
      expect(audit?.before).toMatchObject({ amountInr: 3000, planName: 'Monthly Plan', reference: 'UTR123' });
      expect(audit?.after).toMatchObject({ amountInr: 2500, planName: null, reference: 'UTR000' });
    });

    it('checks the months; only the Admin edits; a void payment is closed', async () => {
      const admin = await as('ADMIN');
      const id = (await api('POST', '', admin, body())).json().id;
      expect((await api('PATCH', `/${id}`, admin, { periodFrom: '2027-02' })).json().code).toBe('PAYMENT_PERIOD');
      expect((await api('PATCH', `/${id}`, await as('SUPER_COACH'), { notes: 'x' })).statusCode).toBe(403);
      await api('POST', `/${id}/void`, admin, { confirm: true, reason: 'Entered twice' });
      expect((await api('PATCH', `/${id}`, admin, { notes: 'Late note' })).statusCode).toBe(409);
    });
  });
});
