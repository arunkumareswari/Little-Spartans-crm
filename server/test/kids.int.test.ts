import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { FakeClock } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

// "Now" is Sun 29 Nov 2026, 10:00 IST: the reference point of plan 03 §10.
const clock = new FakeClock(new Date('2026-11-29T04:30:00Z'));
let ctx: TestContext;
let batchId: string;
let kkNagar: string;
const cookies = new Map<RoleName, string>();

beforeAll(async () => {
  ctx = await createTestContext({}, { clock });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});

async function call(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, role: RoleName | null, payload?: unknown) {
  let cookie: string | undefined;
  if (role) {
    if (!cookies.has(role)) cookies.set(role, await loginAs(ctx, role));
    cookie = cookies.get(role);
  }
  return ctx.app.inject({ method, url: `/api/v1${url}`, payload: payload as object | undefined, headers: { ...(cookie ? { cookie } : {}), origin: WEB_ORIGIN } });
}
const admin = (method: Parameters<typeof call>[0], url: string, payload?: unknown) => call(method, url, 'ADMIN', payload);
const CONFIRM = { confirm: true, reason: 'Parent asked on the phone' };

beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  cookies.clear();
  kkNagar = (await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '#1063, Munusamy Salai, Chennai' } })).id;
  const gamers = await ctx.prisma.program.create({ data: { name: 'Multi-Sports Gamers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60, defaultSessionsTotal: 24 } });
  const res = await admin('POST', '/batches', { programId: gamers.id, centerId: kkNagar, name: 'Gamers Tue/Thu', daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00', capacity: 2, validFrom: '2026-12-01' });
  expect(res.statusCode).toBe(201);
  batchId = res.json().batch.id;
  for (const date of ['2026-12-24', '2026-12-31']) {
    expect((await admin('POST', '/holidays', { scope: 'GLOBAL', dateFrom: date, dateTo: date, reason: 'PUBLIC' })).statusCode).toBe(201);
  }
});

const guardian = (phone = '98400 12345', over: Record<string, unknown> = {}) => ({ phone, fullName: 'Priya', relationship: 'MOTHER', ...over });
const newKid = (over: { child?: object; guardians?: object[]; consent?: object; enrolment?: object } = {}) => ({
  child: { firstName: 'Aarav', dob: '2022-03-10', specialNeeds: false, ...over.child },
  guardians: over.guardians ?? [guardian()],
  consent: { dataProcessing: true, photoVideo: false, whatsapp: true, ...over.consent },
  enrolment: { batchId, startDate: '2026-12-01', ...over.enrolment },
});
async function enrolKid(over: Parameters<typeof newKid>[0] = {}) {
  const res = await admin('POST', '/kids', newKid(over));
  expect(res.statusCode, res.body).toBe(201);
  return res.json();
}

describe('batch roster and seats', () => {
  it('counts a kid in the batch once enrolled, lists them on the roster, and drops them when withdrawn', async () => {
    expect((await admin('GET', `/batches/${batchId}`)).json().enrolled).toBe(0);
    const kid = await enrolKid();
    expect((await admin('GET', `/batches/${batchId}`)).json().enrolled).toBe(1);
    const roster = await admin('GET', `/batches/${batchId}/roster`);
    expect(roster.statusCode).toBe(200);
    expect(roster.json().items).toEqual([expect.objectContaining({ code: kid.code, name: 'Aarav', phase: 'UPCOMING', startDate: '2026-12-01' })]);
    const enrolment = kid.enrolments[0];
    const out = await admin('POST', `/enrolments/${enrolment.id}/withdraw`, { ...CONFIRM, effectiveDate: '2026-11-29', version: enrolment.version });
    expect(out.statusCode, out.body).toBe(200);
    expect((await admin('GET', `/batches/${batchId}`)).json().enrolled).toBe(0);
    expect((await admin('GET', `/batches/${batchId}/roster`)).json().items).toEqual([]);
    expect((await call('GET', `/batches/${batchId}/roster`, 'COACH')).statusCode).toBe(403);
  });
});

describe('the class list for the Super Coach', () => {
  it('names the kid and the class, never the parent', async () => {
    const kid = await enrolKid();
    const res = await call('GET', '/kids/class-list?limit=100', 'SUPER_COACH');
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().items).toEqual([expect.objectContaining({ code: kid.code, firstName: 'Aarav', current: expect.objectContaining({ phase: 'UPCOMING', batch: expect.objectContaining({ id: batchId }) }) })]);
    expect(res.body).not.toMatch(/Priya|9840012345|paymentNote|primaryGuardian/);
    expect((await call('GET', '/kids/class-list', 'COACH')).statusCode).toBe(403);
    expect((await call('GET', '/kids', 'SUPER_COACH')).statusCode).toBe(403);
  });
});

describe('a pack that waits for payment', () => {
  it('holds the seat but stays off the class list until paid and activated', async () => {
    const kid = await enrolKid({ enrolment: { pending: true } });
    const pack = kid.enrolments[0];
    expect(pack.phase).toBe('PENDING');
    expect((await admin('GET', `/batches/${batchId}`)).json().enrolled).toBe(1); // the seat is held
    expect((await admin('GET', `/batches/${batchId}/roster`)).json().items).toEqual([]);

    const early = await admin('POST', `/enrolments/${pack.id}/activate`);
    expect(early.statusCode).toBeGreaterThanOrEqual(400);
    expect(early.json().code).toBe('PAYMENT_REQUIRED');

    const paid = await admin('POST', '/payments', { childId: kid.id, periodFrom: '2026-12', periodTo: '2026-12', amountInr: 3000, method: 'CASH', paidOn: '2026-11-29' });
    expect(paid.statusCode, paid.body).toBe(201);
    const on = await admin('POST', `/enrolments/${pack.id}/activate`);
    expect(on.statusCode, on.body).toBe(200);
    expect(on.json().enrolments[0]).toMatchObject({ phase: 'UPCOMING', firstSessionDate: '2026-12-01', endDate: '2027-02-25' });
    expect((await admin('GET', `/batches/${batchId}/roster`)).json().items).toEqual([expect.objectContaining({ code: kid.code })]);
    expect(await ctx.prisma.auditLog.count({ where: { action: 'enrolment.activate', entityId: pack.id } })).toBe(1);
    expect((await admin('POST', `/enrolments/${pack.id}/activate`)).statusCode).toBe(409);
  });
});

describe('the class count comes from the program and the plan (K-27)', () => {
  const plan = (over: object = {}) => ctx.prisma.membershipPlan.create({ data: { name: 'Quarterly Plan', priceInr: 7500, durationMonths: 3, registrationFeeInr: 1000, paidWeeks: 12, extraWeeks: 1, ...over } });
  const preview = (planId: string) => admin('POST', '/enrolments/preview', { batchId, startDate: '2026-12-01', dob: '2022-03-10', planId });

  it('12 paid weeks x 2 classes = 24 classes; the extra week only allows 2 compensation classes', async () => {
    const quarterly = await plan();
    expect((await preview(quarterly.id)).json()).toMatchObject({ sessionsTotal: 24, endDate: '2027-02-25', problems: [] });
    const kid = await enrolKid({ enrolment: { planId: quarterly.id } });
    expect(kid.enrolments[0]).toMatchObject({ sessionsTotal: 24, compensationMax: 2, endDate: '2027-02-25', plan: { id: quarterly.id, name: 'Quarterly Plan' } });
    expect((await admin('DELETE', `/membership-plans/${quarterly.id}`, CONFIRM)).json().code).toBe('PLAN_IN_USE');
  });

  it('a program with one class a week gives half the classes', async () => {
    const quarterly = await plan();
    await ctx.prisma.program.updateMany({ data: { sessionsPerWeek: 1 } });
    expect((await preview(quarterly.id)).json().sessionsTotal).toBe(12);
  });

  it('refuses a plan the program does not offer, and an inactive plan', async () => {
    const [monthly, quarterly] = [await plan({ name: 'Monthly Plan' }), await plan()];
    await ctx.prisma.program.updateMany({ data: { planIds: [quarterly.id] } });
    const res = await admin('POST', '/kids', newKid({ enrolment: { planId: monthly.id } }));
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('PLAN_NOT_OFFERED');
    expect((await preview(quarterly.id)).json().problems).toEqual([]);
    expect((await admin('DELETE', `/membership-plans/${quarterly.id}`, CONFIRM)).json().code).toBe('PLAN_IN_USE');
    await ctx.prisma.membershipPlan.update({ where: { id: quarterly.id }, data: { status: 'INACTIVE' } });
    expect((await preview(quarterly.id)).json().problems[0].code).toBe('PLAN_NOT_OFFERED');
  });
});

describe('S1: enrol a new kid', () => {
  it('previews first session, end date and seats, then creates everything in one go', async () => {
    const preview = await admin('POST', '/enrolments/preview', { batchId, startDate: '2026-12-01', dob: '2022-03-10' });
    expect(preview.json()).toMatchObject({ firstSessionDate: '2026-12-01', endDate: '2027-02-25', sessionsTotal: 24, ageMonths: 56, outsideAgeBand: false, seatsLeft: 2, problems: [] });

    const kid = await enrolKid();
    expect(kid).toMatchObject({ code: 'LS-KID-26001', ageMonths: 56 });
    expect(kid.guardians).toHaveLength(1);
    expect(kid.enrolments[0]).toMatchObject({ phase: 'UPCOMING', termNo: 1, sessionsTotal: 24, sessionsLeft: 24, firstSessionDate: '2026-12-01', endDate: '2027-02-25' });
    expect(kid.consents.map((c: { purpose: string }) => c.purpose).sort()).toEqual(['DATA_PROCESSING', 'WHATSAPP_UTILITY']);

    const parentUser = await ctx.prisma.user.findFirst({ where: { phoneE164: '+919840012345' }, include: { roles: true } });
    expect(parentUser).toMatchObject({ status: 'INVITED', passwordHash: null });
    expect(parentUser!.roles.map((r) => r.role)).toEqual(['PARENT']);
    const audits = (await ctx.prisma.auditLog.findMany()).map((a) => a.action);
    expect(audits).toEqual(expect.arrayContaining(['child.create', 'enrolment.create']));
    expect(await ctx.prisma.domainEvent.count({ where: { type: 'ENROLMENT_ACTIVATED' } })).toBe(1);
    expect((await admin('GET', '/kids')).json().items[0]).toMatchObject({ code: 'LS-KID-26001', primaryGuardian: { name: 'Priya' } });
  });

  it('K-10 enrols without any tick: fee and class messages are on, offers are not, and no consent row is made up', async () => {
    const { consent: _none, ...body } = newKid();
    const res = await admin('POST', '/kids', body);
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json().consents).toEqual([]);
    expect(await ctx.prisma.parent.findFirstOrThrow()).toMatchObject({ whatsappOptIn: true, whatsappMarketingOptIn: false });
  });

  it('K-03 names the guardian phone field when it is invalid', async () => {
    const res = await admin('POST', '/kids', newKid({ guardians: [guardian('123')] }));
    expect(res.statusCode).toBe(400);
    expect(JSON.stringify(res.json())).toContain('guardians/0/phone');
  });

  it('K-05 refuses a phone that belongs to staff', async () => {
    await ctx.prisma.user.create({ data: { fullName: 'Coach', phoneE164: '+919840099999', status: 'ACTIVE', roles: { create: [{ role: 'COACH' }] } } });
    const res = await admin('POST', '/kids', newKid({ guardians: [guardian('98400 99999')] }));
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('PHONE_BELONGS_TO_STAFF');
    expect((await admin('GET', '/parents/lookup?phone=98400%2099999')).statusCode).toBe(409);
  });
});

describe('S2: age band and capacity', () => {
  it('K-23 needs a reason outside the band, then flags the kid', async () => {
    const outside = { child: { firstName: 'Meera', dob: '2021-06-15' }, guardians: [guardian('98400 22222', { fullName: 'Lakshmi' })] };
    const refused = await admin('POST', '/kids', newKid(outside));
    expect(refused.statusCode).toBe(422);
    expect(refused.json()).toMatchObject({ code: 'OUTSIDE_AGE_BAND' });
    const kid = await enrolKid({ ...outside, enrolment: { ageBandOverrideReason: 'Coach assessed her at Gamers level' } });
    expect(kid.flags).toContain('outsideAgeBand');
  });

  it('K-24 a third kid in a batch of two is refused', async () => {
    await enrolKid();
    await enrolKid({ child: { firstName: 'Diya', dob: '2022-08-01' }, guardians: [guardian('98400 33333', { fullName: 'Anu' })] });
    const res = await admin('POST', '/kids', newKid({ child: { firstName: 'Ravi', dob: '2022-05-05' }, guardians: [guardian('98400 44444', { fullName: 'Sam' })] }));
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('BATCH_FULL');
  });
});

describe('S3: the calendar moves the end date', () => {
  it('K-33 a holiday on Tue 5 Jan 2027 moves the end to Tue 2 Mar 2027, and removing it puts it back', async () => {
    const kid = await enrolKid();
    const declared = await admin('POST', '/holidays', { scope: 'GLOBAL', dateFrom: '2027-01-05', dateTo: '2027-01-05', reason: 'OTHER' });
    expect(declared.statusCode).toBe(201);
    expect((await admin('GET', `/kids/${kid.id}`)).json().enrolments[0].endDate).toBe('2027-03-02');
    expect(await ctx.prisma.auditLog.count({ where: { action: 'enrolment.end_date_recalculated' } })).toBe(1);

    expect((await admin('DELETE', `/holidays/${declared.json().holiday.id}`, CONFIRM)).statusCode).toBe(204);
    expect((await admin('GET', `/kids/${kid.id}`)).json().enrolments[0].endDate).toBe('2027-02-25');
  });

  it('K-34 a batch with running enrolments cannot be closed', async () => {
    await enrolKid();
    const res = await admin('POST', `/batches/${batchId}/close`, CONFIRM);
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('HAS_ACTIVE_ENROLMENTS');
  });

  it('K-33 shrinking the batch below the kid’s sessions is refused', async () => {
    await enrolKid();
    const res = await admin('PATCH', `/batches/${batchId}`, { validTo: '2027-01-12', ...CONFIRM });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('ENROLMENTS_WOULD_BREAK');
  });
});

describe('GET /enrolments/:id/classes', () => {
  it('lists every class to the end of the plan with its number, holidays and attendance', async () => {
    const kid = await enrolKid();
    const id = kid.enrolments[0].id;
    let items = (await admin('GET', `/enrolments/${id}/classes`)).json().items as { date: string; status: string; number: number | null; startTime: string; sessionId: string | null }[];
    expect(items.filter((d) => d.number !== null)).toHaveLength(24);
    expect(items[0]).toMatchObject({ date: '2026-12-01', number: 1, status: 'SCHEDULED', startTime: '17:00', endTime: '18:00', coaches: [] });
    expect(items.at(-1)).toMatchObject({ date: '2027-02-25', number: 24, status: 'SCHEDULED', sessionId: null }); // beyond the generated classes
    expect(items.filter((d) => d.status === 'HOLIDAY').map((d) => d.date)).toEqual(['2026-12-24', '2026-12-31']);

    const mark = (i: number, status: string) =>
      ctx.prisma.attendance.create({ data: { sessionId: items[i]!.sessionId!, childId: kid.id, enrolmentId: id, status: status as 'PRESENT', markedBy: kid.id, markedAt: new Date() } });
    await mark(0, 'PRESENT');
    await mark(1, 'ABSENT');
    items = (await admin('GET', `/enrolments/${id}/classes`)).json().items;
    expect(items.slice(0, 3).map((d) => d.status)).toEqual(['PRESENT', 'ABSENT', 'SCHEDULED']);
    expect((await call('GET', `/enrolments/${id}/classes`, 'PARENT')).statusCode).toBe(403);
  });
});

describe('renewing a plan: next term, payment, activate', () => {
  const pay = (childId: string, month: string) => admin('POST', '/payments', { childId, periodFrom: month, periodTo: month, amountInr: 3000, method: 'CASH', paidOn: '2026-11-29' });

  it('waits for its own payment: the earlier term, still paid in that month, does not count', async () => {
    const kid = await enrolKid();
    const term1 = kid.enrolments[0]; // 1 Dec to 25 Feb
    expect((await admin('POST', '/payments', { childId: kid.id, periodFrom: '2026-12', periodTo: '2027-02', amountInr: 7500, method: 'CASH', paidOn: '2026-11-29' })).statusCode).toBe(201);
    const res = await admin('POST', `/kids/${kid.id}/enrolments`, { batchId, renewalOfId: term1.id, renewalVersion: term1.version, pending: true });
    expect(res.statusCode, res.body).toBe(201);
    const term2 = res.json().enrolments.find((e: { termNo: number }) => e.termNo === 2);
    expect(term2).toMatchObject({ phase: 'PENDING', startDate: '2027-02-26', firstSessionDate: '2027-03-02' });
    expect((await admin('POST', `/enrolments/${term2.id}/activate`)).json().code).toBe('PAYMENT_REQUIRED');
    expect((await admin('POST', `/kids/${kid.id}/enrolments`, { batchId, renewalOfId: term2.id })).json().code).toBe('CANNOT_RENEW_PENDING');
    expect((await pay(kid.id, '2027-02')).statusCode).toBe(201);
    const on = await admin('POST', `/enrolments/${term2.id}/activate`);
    expect(on.statusCode, on.body).toBe(200);
    expect(on.json().enrolments.map((e: { phase: string }) => e.phase)).toEqual(['UPCOMING', 'UPCOMING']);
    expect(await ctx.prisma.domainEvent.count({ where: { type: 'ENROLMENT_RENEWED' } })).toBe(1);
  });

  it('a renewal cancelled before payment lets the earlier term be renewed again', async () => {
    const kid = await enrolKid();
    const renew = () => admin('POST', `/kids/${kid.id}/enrolments`, { batchId, renewalOfId: kid.enrolments[0].id, pending: true });
    const term2 = (await renew()).json().enrolments.find((e: { phase: string }) => e.phase === 'PENDING');
    expect((await renew()).json().code).toBe('ALREADY_RENEWED');
    expect((await admin('POST', `/enrolments/${term2.id}/withdraw`, { ...CONFIRM, effectiveDate: '2026-11-29', version: term2.version })).statusCode).toBe(200);
    expect((await renew()).statusCode).toBe(201);
  });

  it('a holiday that moves the end of the first term moves the start of the next one', async () => {
    const kid = await enrolKid();
    const term2 = (await admin('POST', `/kids/${kid.id}/enrolments`, { batchId, renewalOfId: kid.enrolments[0].id, startDate: '2027-02-26' })).json().enrolments.find((e: { termNo: number }) => e.termNo === 2);
    expect(term2.firstSessionDate).toBe('2027-03-02');
    expect((await admin('POST', '/holidays', { scope: 'GLOBAL', dateFrom: '2027-01-05', dateTo: '2027-01-05', reason: 'PUBLIC' })).statusCode).toBe(201);
    const after = (await admin('GET', `/kids/${kid.id}`)).json().enrolments;
    expect(after.find((e: { termNo: number }) => e.termNo === 1).endDate).toBe('2027-03-02');
    expect(after.find((e: { termNo: number }) => e.termNo === 2).firstSessionDate).toBe('2027-03-04');
  });
});

describe('S4: same parent, renew, withdraw', () => {
  it('K-04 reuses the parent; K-28 renews as term 2; K-50 withdrawal frees the seat', async () => {
    const aarav = await enrolKid();
    const lookup = (await admin('GET', '/parents/lookup?phone=98400%2012345')).json();
    expect(lookup).toMatchObject({ found: true, fullName: 'Priya', kids: [{ code: 'LS-KID-26001' }] });

    const diya = await enrolKid({ child: { firstName: 'Diya', dob: '2022-08-01' } });
    expect(await ctx.prisma.parent.count()).toBe(1);
    expect(diya.code).toBe('LS-KID-26002');

    const renewal = await admin('POST', `/kids/${aarav.id}/enrolments`, { batchId, renewalOfId: aarav.enrolments[0].id, renewalVersion: aarav.enrolments[0].version });
    expect(renewal.statusCode, renewal.body).toBe(201);
    const term2 = renewal.json().enrolments.find((e: { termNo: number }) => e.termNo === 2);
    expect(term2).toMatchObject({ startDate: '2027-02-26', firstSessionDate: '2027-03-02' });
    expect(renewal.json().flags).toContain('reEnrolled');
    expect((await admin('POST', `/kids/${aarav.id}/enrolments`, { batchId, renewalOfId: aarav.enrolments[0].id })).json().code).toBe('ALREADY_RENEWED');

    const withdrawn = await admin('POST', `/enrolments/${diya.enrolments[0].id}/withdraw`, { ...CONFIRM, effectiveDate: '2026-11-29', version: diya.enrolments[0].version });
    expect(withdrawn.statusCode, withdrawn.body).toBe(200);
    expect(withdrawn.json().enrolments[0]).toMatchObject({ phase: 'WITHDRAWN', sessionsLeft: null });
    expect((await admin('POST', `/enrolments/${diya.enrolments[0].id}/withdraw`, { ...CONFIRM, effectiveDate: '2026-11-29', version: 2 })).json().code).toBe('ALREADY_WITHDRAWN');
    expect((await admin('POST', '/enrolments/preview', { batchId, startDate: '2026-12-01', dob: '2022-05-05' })).json().seatsLeft).toBe(1);
  });

  it('K-25 the same kid cannot join the same program twice at once', async () => {
    const kid = await enrolKid();
    const res = await admin('POST', `/kids/${kid.id}/enrolments`, { batchId, startDate: '2026-12-01' });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('ALREADY_ENROLLED');
  });
});

describe('list, filters and the KPI summary', () => {
  it('filters by branch and phase, searches by parent phone, and counts distinct kids', async () => {
    await enrolKid();
    await enrolKid({ child: { firstName: 'Diya', dob: '2022-08-01', specialNeeds: true }, guardians: [guardian('98400 33333', { fullName: 'Anu' })] });
    expect((await admin('GET', '/kids/summary')).json()).toEqual({ running: 0, endingSoon: 0, upcoming: 2 });
    expect((await admin('GET', `/kids?centerId=${kkNagar}&phase=UPCOMING`)).json().total).toBe(2);
    expect((await admin('GET', '/kids?phase=RUNNING')).json().total).toBe(0);
    expect((await admin('GET', '/kids?flag=specialNeeds')).json().items.map((k: { firstName: string }) => k.firstName)).toEqual(['Diya']);
    expect((await admin('GET', '/kids?search=33333')).json().items).toHaveLength(1);
    expect((await admin('GET', '/kids?search=LS-KID-26001')).json().items[0].firstName).toBe('Aarav');
  });
});

describe('guardians, consents and care notes', () => {
  it('K-08 changing a phone needs a reason, is audited masked, and signs the parent out', async () => {
    const kid = await enrolKid();
    const parentId = kid.guardians[0].id;
    const res = await admin('PATCH', `/kids/${kid.id}/guardians/${parentId}`, { phone: { value: '98400 55555', confirm: true, reason: 'New SIM' } });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().guardians[0].phoneE164).toBe('+919840055555');
    const entry = await ctx.prisma.auditLog.findFirst({ where: { action: 'parent.phone_change' } });
    expect(entry).toMatchObject({ reason: 'New SIM' });
    expect(JSON.stringify(entry)).not.toContain('9840012345');
  });

  it('K-09 the last guardian cannot be removed; with two, the primary moves', async () => {
    const kid = await enrolKid();
    expect((await admin('DELETE', `/kids/${kid.id}/guardians/${kid.guardians[0].id}`, CONFIRM)).json().code).toBe('LAST_GUARDIAN');
    const two = await admin('POST', `/kids/${kid.id}/guardians`, { phone: '98400 66666', fullName: 'Ravi', relationship: 'FATHER' });
    expect(two.statusCode, two.body).toBe(201);
    const removed = await admin('DELETE', `/kids/${kid.id}/guardians/${kid.guardians[0].id}`, CONFIRM);
    expect(removed.json().guardians).toMatchObject([{ fullName: 'Ravi', isPrimary: true }]);
  });

  it('K-12 data-processing consent cannot be withdrawn while a term runs; consents are never deleted', async () => {
    const kid = await enrolKid();
    const consent = kid.consents.find((c: { purpose: string }) => c.purpose === 'DATA_PROCESSING');
    expect((await admin('POST', `/kids/${kid.id}/consents/${consent.id}/withdraw`, CONFIRM)).json().code).toBe('CONSENT_IN_USE');
    const wa = kid.consents.find((c: { purpose: string }) => c.purpose === 'WHATSAPP_UTILITY');
    const res = await admin('POST', `/kids/${kid.id}/consents/${wa.id}/withdraw`, CONFIRM);
    expect(res.json().consents.find((c: { id: string }) => c.id === wa.id).withdrawnAt).not.toBeNull();
  });

  it('WhatsApp updates and offers are separate consents; the profile switch keeps history and covers all kids of the parent', async () => {
    const kid = await enrolKid({ consent: { whatsapp: true } });
    expect(kid.guardians[0]).toMatchObject({ whatsappOptIn: true, whatsappMarketingOptIn: false });
    const parentId = kid.guardians[0].id;

    // A sibling enrolled with offers ticked and updates not: nothing given earlier is taken back.
    const sibling = await enrolKid({ child: { firstName: 'Meera' }, consent: { whatsapp: false, whatsappMarketing: true } });
    expect(sibling.guardians[0]).toMatchObject({ id: parentId, whatsappOptIn: true, whatsappMarketingOptIn: true });
    expect(sibling.consents.map((c: { purpose: string }) => c.purpose).sort()).toEqual(['DATA_PROCESSING', 'WHATSAPP_MARKETING']);

    const url = (id: string) => `/kids/${id}/guardians/${parentId}/whatsapp-consent`;
    const off = await admin('PUT', url(sibling.id), { utility: false, marketing: true });
    expect(off.statusCode, off.body).toBe(200);
    expect(off.json().guardians[0]).toMatchObject({ whatsappOptIn: false, whatsappMarketingOptIn: true });
    const rows = await ctx.prisma.consent.findMany({ where: { parentId, purpose: 'WHATSAPP_UTILITY' } });
    expect(rows).toHaveLength(1); // the first kid's row, withdrawn and kept
    expect(rows[0]!.withdrawnAt).not.toBeNull();

    await admin('PUT', url(kid.id), { utility: true, marketing: true });
    await admin('PUT', url(kid.id), { utility: true, marketing: true }); // no change: no extra row
    expect(await ctx.prisma.consent.count({ where: { parentId, purpose: 'WHATSAPP_UTILITY' } })).toBe(2);
    expect((await admin('PUT', `/kids/${kid.id}/guardians/${crypto.randomUUID()}/whatsapp-consent`, { utility: true, marketing: true })).json().code).toBe('NOT_A_GUARDIAN');
    expect((await call('PUT', url(kid.id), 'COACH', { utility: true, marketing: true })).statusCode).toBe(403);
  });

  it('K-61 care notes are encrypted at rest, never in the kid record, and every read is logged', async () => {
    const kid = await enrolKid({ child: { specialNeeds: true, specialNeedsNotes: 'Needs a quiet start', medicalNotes: 'Asthma' } });
    expect(JSON.stringify(kid)).not.toContain('Asthma');
    const row = await ctx.prisma.child.findUniqueOrThrow({ where: { id: kid.id } });
    expect(Buffer.from(row.medicalNotesEnc!).toString('utf8')).not.toContain('Asthma');
    const before = await ctx.prisma.auditLog.count({ where: { action: 'child.sensitive.read' } });
    expect((await admin('GET', `/kids/${kid.id}/sensitive`)).json()).toEqual({ specialNeedsNotes: 'Needs a quiet start', medicalNotes: 'Asthma' });
    expect(await ctx.prisma.auditLog.count({ where: { action: 'child.sensitive.read' } })).toBe(before + 1);
    expect((await admin('PUT', `/kids/${kid.id}/sensitive`, { medicalNotes: '' })).statusCode).toBe(200);
    expect((await admin('GET', `/kids/${kid.id}/sensitive`)).json().medicalNotes).toBeNull();
  });

  it('K-60 editing a kid logs the field names, not the values', async () => {
    const kid = await enrolKid();
    const res = await admin('PATCH', `/kids/${kid.id}`, { firstName: 'Aarav K', specialNeeds: true });
    expect(res.json()).toMatchObject({ firstName: 'Aarav K', specialNeeds: true });
    const entry = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'child.update' } });
    expect(JSON.stringify(entry.after)).toContain('firstName');
    expect(JSON.stringify(entry.after)).not.toContain('Aarav K');
  });
});

describe('parents sign in with email and password', () => {
  const parentWithEmail = () => newKid({ guardians: [guardian('98400 12345', { email: 'Priya.R@example.com' })] });
  const tokenFrom = (link: string) => link.split('#token=')[1]!;

  it('admin sends a link, the parent chooses an 8-character password and signs in with email', async () => {
    const kid = (await admin('POST', '/kids', parentWithEmail())).json();
    const parentId = kid.guardians[0].id;
    const invite = await admin('POST', `/kids/${kid.id}/guardians/${parentId}/invite`);
    expect(invite.statusCode, invite.body).toBe(200);
    const token = tokenFrom(invite.json().link);

    const accept = (password: string) => ctx.app.inject({ method: 'POST', url: '/api/v1/auth/invite/accept', payload: { token, password }, headers: { origin: WEB_ORIGIN } });
    for (const weak of ['1234567', '12345678', 'password']) expect((await accept(weak)).statusCode, weak).toBe(400); // too short, or too easy
    expect((await accept('Kv7mQ2xw')).statusCode).toBe(204);

    const login = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'priya.r@example.com', password: 'Kv7mQ2xw' }, headers: { origin: WEB_ORIGIN } });
    expect(login.statusCode, login.body).toBe(200);
    const cookie = `ls_session=${login.cookies.find((c) => c.name === 'ls_session')!.value}`;
    const me = await ctx.app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } });
    expect(me.json()).toMatchObject({ activeRole: 'PARENT', mfaEnabled: false });
    expect((await admin('POST', `/kids/${kid.id}/guardians/${parentId}/invite`)).json().code).toBe('ALREADY_HAS_PASSWORD');
    expect(await ctx.prisma.auditLog.findFirst({ where: { action: 'guardian.invite' } })).not.toBeNull();
  });

  it('a parent without an email cannot be invited; the link is never written to the audit log', async () => {
    const kid = await enrolKid();
    expect((await admin('POST', `/kids/${kid.id}/guardians/${kid.guardians[0].id}/invite`)).json().code).toBe('PARENT_EMAIL_REQUIRED');
    const withEmail = (await admin('PATCH', `/kids/${kid.id}/guardians/${kid.guardians[0].id}`, { email: 'priya@example.com' }));
    expect(withEmail.statusCode, withEmail.body).toBe(200);
    const invite = await admin('POST', `/kids/${kid.id}/guardians/${kid.guardians[0].id}/invite`);
    const token = tokenFrom(invite.json().link);
    expect(JSON.stringify(await ctx.prisma.auditLog.findMany())).not.toContain(token);
  });

  it('an email that belongs to another account is refused', async () => {
    await ctx.prisma.user.create({ data: { fullName: 'Coach', email: 'coach@example.com', status: 'ACTIVE', roles: { create: [{ role: 'COACH' }] } } });
    const res = await admin('POST', '/kids', newKid({ guardians: [guardian('98400 12345', { email: 'coach@example.com' })] }));
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('EMAIL_IN_USE');
    expect(await ctx.prisma.child.count()).toBe(0);
  });
});

describe('RBAC: only ADMIN reaches kids and enrolments', () => {
  it.each<[string, 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', (id: string) => string, (id: string) => unknown]>([
    ['list', 'GET', () => '/kids', () => undefined],
    ['summary', 'GET', () => '/kids/summary', () => undefined],
    ['detail', 'GET', (k) => `/kids/${k}`, () => undefined],
    ['lookup', 'GET', () => '/parents/lookup?phone=9840012345', () => undefined],
    ['preview', 'POST', () => '/enrolments/preview', () => ({ batchId, startDate: '2026-12-01', dob: '2022-03-10' })],
    ['enrol', 'POST', () => '/kids', () => newKid({ guardians: [guardian('98400 77777')] })],
    ['edit', 'PATCH', (k) => `/kids/${k}`, () => ({ specialNeeds: true })],
    ['add guardian', 'POST', (k) => `/kids/${k}/guardians`, () => ({ phone: '98400 88888', fullName: 'Ravi', relationship: 'FATHER' })],
    ['renew', 'POST', (k) => `/kids/${k}/enrolments`, () => ({ batchId, startDate: '2027-02-26' })],
    ['record consent', 'POST', (k) => `/kids/${k}/consents`, () => ({ purpose: 'PHOTO_VIDEO_CAPTURE' })],
    ['send login link', 'POST', (k) => `/kids/${k}/guardians/00000000-0000-7000-8000-000000000001/invite`, () => undefined],
    ['read notes', 'GET', (k) => `/kids/${k}/sensitive`, () => undefined],
    ['write notes', 'PUT', (k) => `/kids/${k}/sensitive`, () => ({ medicalNotes: 'x' })],
    ['withdraw', 'POST', () => '/enrolments/00000000-0000-7000-8000-000000000001/withdraw', () => ({ ...CONFIRM, effectiveDate: '2026-12-01', version: 1 })],
  ])('%s', async (_name, method, url, payload) => {
    const kid = await enrolKid();
    for (const role of ['SUPER_COACH', 'COACH', 'PARENT'] as const) {
      const res = await call(method, url(kid.id), role, payload(kid.id));
      expect(res.statusCode, `${role} ${method} ${url(kid.id)}`).toBe(403);
    }
    expect((await call(method, url(kid.id), null, payload(kid.id))).statusCode).toBe(401);
    const allowed = await call(method, url(kid.id), 'ADMIN', payload(kid.id));
    expect([200, 201, 409, 404]).toContain(allowed.statusCode); // allowed to try; 404/409 come from the data, never 401/403
  });
});

describe('training batch screen: details, pause and waiting list', () => {
  it('saves description, age group and level, and pauses and resumes the batch', async () => {
    const saved = await admin('PATCH', `/batches/${batchId}`, { ...CONFIRM, description: 'Evening squad', ageLabel: '4 - 5 Yrs', level: 'Beginner', status: 'PAUSED' });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json().batch).toMatchObject({ description: 'Evening squad', ageLabel: '4 - 5 Yrs', level: 'Beginner', status: 'PAUSED' });
    expect((await admin('POST', '/kids', newKid())).statusCode).toBe(422); // a paused batch takes no new enrolments
    expect((await admin('PATCH', `/batches/${batchId}`, { ...CONFIRM, status: 'ACTIVE' })).json().batch.status).toBe('ACTIVE');
  });

  it('keeps a waiting list: once per kid, not for enrolled kids, Admin only', async () => {
    const enrolled = await enrolKid();
    const waiting = await enrolKid({ child: { firstName: 'Diya' }, guardians: [guardian('98400 22222')] });
    const url = `/batches/${batchId}/waitlist`;
    expect((await admin('POST', url, { childId: enrolled.id })).statusCode).toBe(409);

    const withdrawn = (await admin('GET', `/batches/${batchId}/roster`)).json().items.find((r: { kidId: string }) => r.kidId === waiting.id);
    expect((await admin('POST', `/enrolments/${withdrawn.enrolmentId}/withdraw`, { ...CONFIRM, effectiveDate: '2026-12-01', version: withdrawn.version })).statusCode).toBe(200);

    for (let i = 0; i < 2; i++) expect((await admin('POST', url, { childId: waiting.id })).statusCode).toBe(204);
    expect((await admin('GET', url)).json().items).toMatchObject([{ kidId: waiting.id, name: 'Diya' }]);
    expect((await admin('GET', `/batches/${batchId}`)).json().waitlisted).toBe(1);
    expect((await call('GET', url, 'COACH')).statusCode).toBe(403);

    expect((await admin('DELETE', `${url}/${waiting.id}`)).statusCode).toBe(204);
    expect((await admin('DELETE', `${url}/${waiting.id}`)).statusCode).toBe(404);
  });
});

describe('internal comments on a kid', () => {
  it('are saved with the author, listed newest first, audited without the text, and Admin only', async () => {
    const admin = { cookie: await loginAs(ctx, 'ADMIN'), origin: WEB_ORIGIN };
    const child = await ctx.prisma.child.create({ data: { code: 'LS-2026-9001', firstName: 'Aarav', dob: new Date('2022-03-10') } });
    const url = `/api/v1/kids/${child.id}/comments`;
    for (const body of ['Allergic to dust', 'Parent prefers weekends']) {
      expect((await ctx.app.inject({ method: 'POST', url, headers: admin, payload: { body } })).statusCode).toBe(201);
    }
    const items = (await ctx.app.inject({ method: 'GET', url, headers: admin })).json().items;
    expect(items.map((c: { body: string }) => c.body)).toEqual(['Parent prefers weekends', 'Allergic to dust']);
    expect(items[0].authorName).toEqual(expect.any(String));
    const audit = await ctx.prisma.auditLog.findMany({ where: { action: 'child.comment' } });
    expect(audit).toHaveLength(2);
    expect(JSON.stringify(audit.map((a) => [a.before, a.after, a.reason]))).not.toContain('Allergic');
    const coach = { cookie: await loginAs(ctx, 'COACH'), origin: WEB_ORIGIN };
    expect((await ctx.app.inject({ method: 'GET', url, headers: coach })).statusCode).toBe(403);
    expect((await ctx.app.inject({ method: 'POST', url, headers: coach, payload: { body: 'x' } })).statusCode).toBe(403);
  });
});

describe('deleting a kid added by mistake', () => {
  const remove = (id: string) => admin('DELETE', `/kids/${id}`, { confirm: true, reason: 'added by mistake' });

  it('removes the kid, the plan and a parent left with no kid', async () => {
    const id = (await admin('POST', '/kids', newKid())).json().id as string;
    expect((await remove(id)).statusCode).toBe(204);
    expect(await ctx.prisma.child.count()).toBe(0);
    expect(await ctx.prisma.enrolment.count()).toBe(0);
    expect(await ctx.prisma.parent.count()).toBe(0);
    expect(await ctx.prisma.auditLog.count({ where: { action: 'child.delete' } })).toBe(1);
  });

  it('keeps a kid who has a payment', async () => {
    const id = (await admin('POST', '/kids', newKid())).json().id as string;
    const programId = (await ctx.prisma.enrolment.findFirstOrThrow()).programId;
    expect((await admin('POST', '/payments', { childId: id, programId, periodFrom: '2026-12', periodTo: '2026-12', amountInr: 1000, method: 'CASH', paidOn: '2026-12-01' })).statusCode).toBe(201);
    const res = await remove(id);
    expect(res.json().code).toBe('KID_HAS_HISTORY');
    expect(await ctx.prisma.child.count()).toBe(1);
  });
});
