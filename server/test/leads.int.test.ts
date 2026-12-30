import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { FakeClock } from './fakes.js';
import { createTestContext, createUser, loginAs, resetDatabase, TEST_PASSWORD, WEB_ORIGIN, type TestContext } from './helpers.js';

// "Now" = Tue 1 Dec 2026, 10:00 IST.
const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
const START = new Date('2026-12-01T04:30:00Z');
let ctx: TestContext;
let centerId: string;
let programId: string;

beforeAll(async () => {
  ctx = await createTestContext({ SESSION_TTL_HOURS: '720' }, { clock }); // the clock jumps days ahead: keep test sessions alive
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});
beforeEach(async () => {
  clock.current = new Date(START);
  await resetDatabase(ctx.prisma);
  centerId = (await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '#1063 Munusamy Salai, KK Nagar, Chennai' } })).id;
  // Gamers: 3.5 to 5 years.
  programId = (await ctx.prisma.program.create({ data: { name: 'Gamers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60 } })).id;
});

const daysLater = (n: number) => (clock.current = new Date(START.getTime() + n * 24 * 60 * 60 * 1000));
const as = async (role: RoleName) => ({ cookie: await loginAs(ctx, role), origin: WEB_ORIGIN });
const api = (method: 'GET' | 'POST' | 'PATCH', url: string, headers: Record<string, string>, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers, ...(payload ? { payload } : {}) });

const form = { parentName: 'Priya Raman', phone: '98765 43210', childName: 'Aarav', childAgeMonths: 48, programId: '', centerId: '', consent: true };
const submitForm = (overrides: object = {}) => {
  const body = { ...form, programId, centerId, ...overrides };
  return ctx.app.inject({ method: 'POST', url: '/api/v1/public/enquiries', headers: { origin: WEB_ORIGIN }, payload: body });
};
const leadCount = () => ctx.prisma.lead.count();
const firstLead = () => ctx.prisma.lead.findFirstOrThrow();
const events = async (type: string) => ctx.prisma.domainEvent.count({ where: { type } });
const audits = async (action: string) => ctx.prisma.auditLog.count({ where: { action } });

async function newLeadViaForm(): Promise<string> {
  expect((await submitForm()).statusCode).toBe(202);
  return (await firstLead()).id;
}

const slot = { startTime: '17:00' };
async function bookDemo(headers: Record<string, string>, leadId: string, date = '2026-12-05', extra: object = {}) {
  return api('POST', '/demos', headers, { leadId, centerId, programId, demoDate: date, ...slot, ...extra });
}

describe('RBAC on leads and demos (LLD §5)', () => {
  it.each<[RoleName, number]>([['ADMIN', 200], ['SUPER_COACH', 403], ['COACH', 403], ['PARENT', 403]])('%s GET /leads → %i', async (role, expected) => {
    expect((await api('GET', '/leads', await as(role))).statusCode).toBe(expected);
  });

  it.each<[RoleName, number]>([['ADMIN', 201], ['SUPER_COACH', 403], ['COACH', 403], ['PARENT', 403]])('%s POST /leads → %i', async (role, expected) => {
    const res = await api('POST', '/leads', await as(role), { source: 'PHONE', parentName: 'Meena S', phone: '9811122233' });
    expect(res.statusCode).toBe(expected);
  });

  it.each<[RoleName, number]>([['ADMIN', 200], ['SUPER_COACH', 200], ['COACH', 200], ['PARENT', 403]])('%s GET /demos → %i', async (role, expected) => {
    expect((await api('GET', '/demos', await as(role))).statusCode).toBe(expected);
  });

  it.each<RoleName>(['SUPER_COACH', 'COACH', 'PARENT'])('%s cannot book a demo', async (role) => {
    const headers = await as(role);
    expect((await api('POST', '/demos', headers, { leadId: crypto.randomUUID(), centerId, programId, demoDate: '2026-12-05', startTime: '17:00' })).statusCode).toBe(403);
  });

  it.each<RoleName>(['SUPER_COACH', 'PARENT'])('%s cannot mark a demo', async (role) => {
    expect((await api('POST', `/demos/${crypto.randomUUID()}/mark`, await as(role), { outcome: 'ATTENDED' })).statusCode).toBe(403);
  });

  it('anonymous users cannot read leads', async () => {
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/leads' })).statusCode).toBe(401);
  });
});

describe('public enquiry form', () => {
  it('L-02 creates a NEW website lead with the priority flag, consent time and an outbox event', async () => {
    expect((await submitForm()).statusCode).toBe(202);
    const lead = await firstLead();
    expect(lead).toMatchObject({ code: 'ENQ-0001', source: 'WEBSITE', stage: 'NEW', priorityFlag: true, parentName: 'Priya Raman', childAgeMonths: 48 });
    expect(lead.consentAt).not.toBeNull();
    expect(await events('LEAD_CAPTURED')).toBe(1);
    expect(await audits('lead.capture')).toBe(1);
  });

  it('L-02 refuses a submission without consent', async () => {
    const res = await submitForm({ consent: false });
    expect(res.statusCode).toBe(400);
    expect(await leadCount()).toBe(0);
  });

  it('WhatsApp consent is recorded only when ticked, each kind apart, and a later form never takes it back', async () => {
    await submitForm();
    expect(await firstLead()).toMatchObject({ whatsappConsentAt: null, whatsappMarketingConsentAt: null }); // the enquiry consent alone is not enough
    daysLater(1);
    await submitForm({ whatsappConsent: true });
    const given = (await firstLead()).whatsappConsentAt;
    expect(given?.getTime()).toBe(clock.current.getTime());
    daysLater(2);
    await submitForm({ whatsappMarketingConsent: true });
    const lead = await firstLead();
    expect(lead.whatsappConsentAt).toEqual(given);
    expect(lead.whatsappMarketingConsentAt?.getTime()).toBe(clock.current.getTime());
    const audit = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'lead.merge' }, orderBy: { id: 'desc' } });
    expect(audit.after).toMatchObject({ whatsappMarketingConsent: true, consentSource: 'WEB_FORM' });

    // Staff can record or remove it on the enquiry.
    const edited = await api('PATCH', `/leads/${lead.id}`, await as('ADMIN'), { version: lead.version, whatsappConsent: true, whatsappMarketingConsent: false });
    expect(edited.statusCode, edited.body).toBe(200);
    expect(edited.json()).toMatchObject({ whatsappConsentAt: given!.toISOString(), whatsappMarketingConsentAt: null });
  });

  it('L-01 normalises the phone to +91 and refuses invalid numbers', async () => {
    expect((await submitForm({ phone: '12345' })).statusCode).toBe(400);
    await submitForm();
    expect((await firstLead()).phoneE164).toBe('+919876543210');
  });

  it('L-03 a second submission with the same phone and the same child merges into the open lead', async () => {
    await submitForm();
    daysLater(3);
    expect((await submitForm({ childName: ' aarav ' })).statusCode).toBe(202); // same child: case and spaces do not matter
    expect(await leadCount()).toBe(1);
    const lead = await ctx.prisma.lead.findFirstOrThrow({ include: { activities: true } });
    expect(lead.activities).toHaveLength(2);
    expect(lead.lastResponseAt.getTime()).toBe(clock.current.getTime()); // L-07: the parent responded again
    expect(await audits('lead.merge')).toBe(1);
  });

  it('L-03 siblings share a phone number: another child makes another lead, the same child still merges', async () => {
    const admin = await as('ADMIN');
    await submitForm(); // Aarav, from the web form
    expect((await submitForm({ childName: 'Meera' })).statusCode).toBe(202); // her sister, same phone
    expect(await leadCount()).toBe(2);
    expect((await submitForm({ childName: 'meera' })).statusCode).toBe(202);
    expect(await leadCount()).toBe(2); // Meera again: merged

    const manual = { parentName: 'Priya Raman', phone: '98765 43210', source: 'WALK_IN', programId, centerId };
    const third = await api('POST', '/leads', admin, { ...manual, childName: 'Kiran', childAgeMonths: 48 });
    expect(third.statusCode, third.body).toBe(201);
    const dup = await api('POST', '/leads', admin, { ...manual, childName: 'KIRAN', childAgeMonths: 48 });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().detail).toContain('Kiran');
    expect(await leadCount()).toBe(3);

    // Renaming one sibling onto another is refused, not a 500.
    const lead = third.json();
    const clash = await api('PATCH', `/leads/${lead.id}`, admin, { version: lead.version, childName: 'Aarav' });
    expect(clash.statusCode).toBe(409);
  });

  it('L-03 a phone whose lead is lost gets a new lead', async () => {
    const leadId = await newLeadViaForm();
    await api('POST', `/leads/${leadId}/stage`, await as('ADMIN'), { stage: 'LOST', reason: 'Not interested' });
    await submitForm();
    expect(await leadCount()).toBe(2);
  });

  it('a filled honeypot answers 202 but stores nothing', async () => {
    expect((await submitForm({ website: 'http://spam.example' })).statusCode).toBe(202);
    expect(await leadCount()).toBe(0);
  });

  it('lists only active centres and programs, with no lead data', async () => {
    await ctx.prisma.center.create({ data: { name: 'Closed Branch', address: 'Somewhere in Chennai', status: 'INACTIVE' } });
    const centers = await ctx.app.inject({ method: 'GET', url: '/api/v1/public/centers' });
    expect(centers.json().map((c: { name: string }) => c.name)).toEqual(['KK Nagar']);
    const programs = await ctx.app.inject({ method: 'GET', url: '/api/v1/public/programs' });
    expect(programs.statusCode).toBe(200);
    expect(programs.json()[0]).toEqual({ id: programId, name: 'Gamers', minAgeMonths: 42, maxAgeMonths: 60, centerIds: [] });
  });
});

describe('manual leads and stages', () => {
  it('L-04 admin adds a phone lead without a priority flag; a second lead with the same phone is a 409', async () => {
    const headers = await as('ADMIN');
    const created = await api('POST', '/leads', headers, { source: 'PHONE', parentName: 'Meena S', phone: '+91 98111 22233' });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ stage: 'NEW', priorityFlag: false, source: 'PHONE', phoneE164: '+919811122233' });
    expect((await api('POST', '/leads', headers, { source: 'WALK_IN', parentName: 'Meena S', phone: '9811122233' })).statusCode).toBe(409);
  });

  it('L-09 the first call clears the priority flag and moves NEW to CONTACTED', async () => {
    const leadId = await newLeadViaForm();
    const res = await api('POST', `/leads/${leadId}/activities`, await as('ADMIN'), { type: 'CALL', body: 'Spoke to mother', countsAsResponse: true });
    expect(res.statusCode).toBe(201);
    expect(await firstLead()).toMatchObject({ stage: 'CONTACTED', priorityFlag: false });
  });

  it('L-08 closing or losing needs a reason; a closed lead can be reopened with a reason', async () => {
    const headers = await as('ADMIN');
    const leadId = await newLeadViaForm();
    expect((await api('POST', `/leads/${leadId}/stage`, headers, { stage: 'CLOSED' })).statusCode).toBe(400);
    const closed = await api('POST', `/leads/${leadId}/stage`, headers, { stage: 'CLOSED', reason: 'Moved to another city' });
    expect(closed.json()).toMatchObject({ stage: 'CLOSED', closedReason: 'Moved to another city' });
    expect((await api('POST', `/leads/${leadId}/stage`, headers, { stage: 'LOST', reason: 'x not allowed' })).statusCode).toBe(422);
    expect((await api('POST', `/leads/${leadId}/stage`, headers, { stage: 'CONTACTED' })).statusCode).toBe(400); // reopen needs a reason
    const reopened = await api('POST', `/leads/${leadId}/stage`, headers, { stage: 'CONTACTED', reason: 'Parent called back' });
    expect(reopened.json()).toMatchObject({ stage: 'CONTACTED', closedReason: null });
  });

  it('L-10 an edit with an old version is a 409', async () => {
    const headers = await as('ADMIN');
    const leadId = await newLeadViaForm();
    const lead = (await api('GET', `/leads/${leadId}`, headers)).json();
    expect((await api('PATCH', `/leads/${leadId}`, headers, { version: lead.version, childName: 'Aarav Raman' })).statusCode).toBe(200);
    expect((await api('PATCH', `/leads/${leadId}`, headers, { version: lead.version, childName: 'Other' })).statusCode).toBe(409);
  });

  it('lists leads with filters and counts', async () => {
    const headers = await as('ADMIN');
    await newLeadViaForm();
    await api('POST', '/leads', headers, { source: 'INSTAGRAM', parentName: 'Kavya N', phone: '9822233344' });
    const web = (await api('GET', '/leads?source=WEBSITE', headers)).json();
    expect(web.total).toBe(1);
    expect(web.items[0]).toMatchObject({ isStale: false, daysSinceResponse: 0, programName: 'Gamers', centerName: 'KK Nagar' });
    const counts = (await api('GET', '/leads/counts', headers)).json();
    expect(counts).toMatchObject({ total: 2, open: 2, stale: 0, priority: 1 });
    expect(counts.byStage.NEW).toBe(2);
  });
});

describe('demo openings (the classes of a batch)', () => {
  it('lists the upcoming classes of the centre and program, with seats, and skips holidays and other programs', async () => {
    const admin = await as('ADMIN');
    // Tue/Thu 17:00-18:00 batch; the clock starts on a day well before its first class.
    const made = await api('POST', '/batches', admin, { programId, centerId, name: 'Gamers Tue/Thu', daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00', capacity: 10, validFrom: '2026-12-01' });
    expect(made.statusCode, made.body).toBe(201);
    const otherProgram = (await ctx.prisma.program.create({ data: { name: 'Teamers', family: 'MULTI_SPORTS', minAgeMonths: 60, maxAgeMonths: 84 } })).id;
    await api('POST', '/batches', admin, { programId: otherProgram, centerId, name: 'Teamers Sat', daysOfWeek: [6], startTime: '09:00', endTime: '10:00', capacity: 10, validFrom: '2026-12-01' });

    const res = await api('GET', `/demos/openings?centerId=${centerId}&programId=${programId}&days=30`, admin);
    expect(res.statusCode, res.body).toBe(200);
    const list = res.json() as { date: string; startTime: string; endTime: string; batchName: string; seatsLeft: number }[];
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((o) => o.batchName === 'Gamers Tue/Thu' && o.startTime === '17:00' && o.endTime === '18:00' && o.seatsLeft === 10)).toBe(true);
    // Only Tuesdays and Thursdays, in date order, and never a Teamers (Saturday) class.
    const weekdays = list.map((o) => new Date(`${o.date}T00:00:00Z`).getUTCDay());
    expect(weekdays.every((d) => d === 2 || d === 4)).toBe(true);
    expect([...list].sort((a, b) => a.date.localeCompare(b.date))).toEqual(list);

    // A holiday on one of those days removes it from the list.
    const first = list[0]!.date;
    await ctx.prisma.session.updateMany({ where: { sessionDate: new Date(`${first}T00:00:00Z`) }, data: { status: 'HOLIDAY' } });
    const after = (await api('GET', `/demos/openings?centerId=${centerId}&programId=${programId}&days=30`, admin)).json() as { date: string }[];
    expect(after.some((o) => o.date === first)).toBe(false);
  });

  it('L-12 the web form shows the class times (nothing else) and books the picked class', async () => {
    await api('POST', '/batches', await as('ADMIN'), { programId, centerId, name: 'Gamers Tue/Thu', daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00', capacity: 10, validFrom: '2026-12-01' });
    const times = await ctx.app.inject({ method: 'GET', url: `/api/v1/public/class-times?centerId=${centerId}&programId=${programId}` });
    expect(times.statusCode, times.body).toBe(200);
    expect(times.json()[0]).toEqual({ date: '2026-12-01', startTime: '17:00', endTime: '18:00' });

    const pick = { childAgeMonths: undefined, childDob: '2022-11-01', demoDate: '2026-12-03', demoTime: '17:00' };
    expect((await submitForm({ ...pick, demoDate: '2026-12-04' })).json().code).toBe('CLASS_NOT_AVAILABLE'); // no class on Friday
    expect((await submitForm({ ...pick, childDob: '2018-11-01' })).json().code).toBe('AGE_OUT_OF_BAND');
    expect((await submitForm({ ...pick, demoTime: undefined })).statusCode).toBe(400);
    expect(await leadCount()).toBe(0);

    expect((await submitForm(pick)).statusCode).toBe(202);
    expect(await ctx.prisma.demoBooking.findFirstOrThrow()).toMatchObject({ bookedVia: 'WEBSITE', createdBy: null, startTime: '17:00', childName: 'Aarav', status: 'BOOKED' });
    expect(await firstLead()).toMatchObject({ stage: 'DEMO_REQUESTED', priorityFlag: true });
    expect(await events('DEMO_BOOKED')).toBe(1);
    // Sent again with another class: the booking stays, the wish is noted.
    expect((await submitForm({ ...pick, demoDate: '2026-12-08' })).statusCode).toBe(202);
    expect(await ctx.prisma.demoBooking.count()).toBe(1);
    expect(await ctx.prisma.leadActivity.count({ where: { body: { contains: 'Asked on the web form for a demo on 2026-12-08' } } })).toBe(1);
  });

  it('a coach can read openings; an anonymous caller cannot', async () => {
    const q = `/demos/openings?centerId=${centerId}&programId=${programId}`;
    expect((await api('GET', q, await as('COACH'))).statusCode).toBe(200);
    expect((await ctx.app.inject({ method: 'GET', url: `/api/v1${q}` })).statusCode).toBe(401);
  });
});

describe('demo booking', () => {
  it('D-01 booking moves the lead to DEMO_REQUESTED and writes audit and the outbox event', async () => {
    const headers = await as('ADMIN');
    const leadId = await newLeadViaForm();
    const res = await bookDemo(headers, leadId);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ code: 'DEMO-0001', status: 'BOOKED', demoDate: '2026-12-05', startTime: '17:00', childName: 'Aarav', centerName: 'KK Nagar', programName: 'Gamers', bookedVia: 'ADMIN' });
    expect(await firstLead()).toMatchObject({ stage: 'DEMO_REQUESTED', priorityFlag: false });
    expect(await events('DEMO_BOOKED')).toBe(1);
    expect(await audits('demo.book')).toBe(1);
  });

  it('D-01 refuses a past slot, an age outside the programme, and a lead that is not open', async () => {
    const headers = await as('ADMIN');
    const leadId = await newLeadViaForm();
    expect((await bookDemo(headers, leadId, '2026-11-30')).json().code).toBe('DEMO_IN_PAST');
    expect((await bookDemo(headers, leadId, '2026-12-01', { startTime: '09:00' })).json().code).toBe('DEMO_IN_PAST'); // today, 09:00 IST already passed
    const tooYoung = (await bookDemo(headers, leadId, '2026-12-05', { childAgeMonths: 20 })).json();
    expect(tooYoung.code).toBe('AGE_OUT_OF_BAND');
    expect(tooYoung.detail).toMatch(/is for ages \d+(\.\d)?-\d+(\.\d)? years\./); // band edges in years, halves kept (30 months is 2.5)
    await api('POST', `/leads/${leadId}/stage`, headers, { stage: 'LOST', reason: 'Not interested' });
    expect((await bookDemo(headers, leadId)).json().code).toBe('LEAD_NOT_OPEN');
    expect(await ctx.prisma.demoBooking.count()).toBe(0);
  });

  it('D-02 a lead can have only one live demo (also a DB index)', async () => {
    const headers = await as('ADMIN');
    const leadId = await newLeadViaForm();
    expect((await bookDemo(headers, leadId)).statusCode).toBe(201);
    const second = await bookDemo(headers, leadId, '2026-12-06');
    expect(second.statusCode).toBe(409);
    expect(second.json().code).toBe('DEMO_ALREADY_BOOKED');
    await expect(
      ctx.prisma.demoBooking.create({ data: { code: 'DEMO-9999', leadId, centerId, programId, demoDate: new Date('2026-12-07'), startTime: '10:00', childName: 'X', childAgeMonths: 48 } }),
    ).rejects.toThrow();
  });

  it('D-03 a reschedule moves the same booking: the code stays and the count goes up', async () => {
    const headers = await as('ADMIN');
    const leadId = await newLeadViaForm();
    const demo = (await bookDemo(headers, leadId)).json();
    const first = await api('POST', `/demos/${demo.id}/reschedule`, headers, { centerId, programId, demoDate: '2026-12-08', startTime: '16:30' });
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toMatchObject({ id: demo.id, code: demo.code, status: 'BOOKED', demoDate: '2026-12-08', startTime: '16:30', rescheduleCount: 1 });
    const second = await api('POST', `/demos/${demo.id}/reschedule`, headers, { centerId, programId, demoDate: '2026-12-09', startTime: '16:30' });
    expect(second.json()).toMatchObject({ id: demo.id, code: demo.code, rescheduleCount: 2 });
    expect(await ctx.prisma.demoBooking.count()).toBe(1);
    expect(await audits('demo.reschedule')).toBe(2);
    expect(await events('DEMO_RESCHEDULED')).toBe(2);
    expect(await firstLead()).toMatchObject({ stage: 'DEMO_REQUESTED' });
  });

  it('D-03 sending the same slot again (a repeated click) is refused and the count does not grow', async () => {
    const headers = await as('ADMIN');
    const leadId = await newLeadViaForm();
    const demo = (await bookDemo(headers, leadId)).json();
    const slot = { centerId, programId, demoDate: '2026-12-08', startTime: '16:30' };
    expect((await api('POST', `/demos/${demo.id}/reschedule`, headers, slot)).statusCode).toBe(200);
    const again = await api('POST', `/demos/${demo.id}/reschedule`, headers, slot);
    expect(again.statusCode).toBe(422);
    expect(again.json()).toMatchObject({ code: 'DEMO_SAME_SLOT' });
    expect(await ctx.prisma.demoBooking.findUnique({ where: { id: demo.id } })).toMatchObject({ rescheduleCount: 1 });
  });

  it('D-03 a reschedule clears the coach and refuses a slot in the past', async () => {
    const headers = await as('ADMIN');
    const coach = await ctx.prisma.user.create({ data: { fullName: 'Coach Karthik', phoneE164: '+919840011111', status: 'ACTIVE', roles: { create: [{ role: 'COACH' }] } } });
    const demo = (await bookDemo(headers, await newLeadViaForm())).json();
    await api('POST', `/demos/${demo.id}/coach`, headers, { coachId: coach.id });
    const past = await api('POST', `/demos/${demo.id}/reschedule`, headers, { centerId, programId, demoDate: '2026-11-20', startTime: '16:30' });
    expect(past.statusCode).toBe(422);
    expect(past.json().code).toBe('DEMO_IN_PAST');
    const ok = await api('POST', `/demos/${demo.id}/reschedule`, headers, { centerId, programId, demoDate: '2026-12-08', startTime: '16:30' });
    expect(ok.json()).toMatchObject({ coachId: null, coachName: null });
  });

  it('D-03 a missed or cancelled demo is booked again by a reschedule; an attended one cannot be moved', async () => {
    const headers = await as('ADMIN');
    const leadId = await newLeadViaForm();
    const demo = (await bookDemo(headers, leadId)).json();
    const slot = { centerId, programId, demoDate: '2026-12-10', startTime: '17:00' };

    daysLater(4); // demo day
    await api('POST', `/demos/${demo.id}/mark`, headers, { outcome: 'NO_SHOW' });
    expect(await firstLead()).toMatchObject({ stage: 'DEMO_NO_SHOW' });
    const missed = await api('POST', `/demos/${demo.id}/reschedule`, headers, slot);
    expect(missed.statusCode, missed.body).toBe(200);
    expect(missed.json()).toMatchObject({ id: demo.id, code: demo.code, status: 'BOOKED', demoDate: '2026-12-10', rescheduleCount: 1, markedBy: null, cancelReason: null });
    expect(await ctx.prisma.demoBooking.count()).toBe(1);
    expect(await firstLead()).toMatchObject({ stage: 'DEMO_REQUESTED' });

    // moved again while booked, then cancelled by the parent, then moved once more: one booking, count 3
    expect((await api('POST', `/demos/${demo.id}/reschedule`, headers, { ...slot, demoDate: '2026-12-11' })).json()).toMatchObject({ rescheduleCount: 2 });
    await api('POST', `/demos/${demo.id}/cancel`, headers, { confirm: true, reason: 'Parent asked', loseLead: false });
    const again = await api('POST', `/demos/${demo.id}/reschedule`, headers, { ...slot, demoDate: '2026-12-14' });
    expect(again.json()).toMatchObject({ code: demo.code, status: 'BOOKED', rescheduleCount: 3 });

    daysLater(13); // 14 Dec
    await api('POST', `/demos/${demo.id}/mark`, headers, { outcome: 'ATTENDED' });
    const done = await api('POST', `/demos/${demo.id}/reschedule`, headers, { ...slot, demoDate: '2026-12-20' });
    expect(done.statusCode).toBe(422);
    expect(done.json().code).toBe('DEMO_NOT_RESCHEDULABLE');
  });

  it('D-03 a lead keeps one booking only: another booking is a reschedule', async () => {
    const headers = await as('ADMIN');
    const leadId = await newLeadViaForm();
    const demo = (await bookDemo(headers, leadId)).json();
    await api('POST', `/demos/${demo.id}/cancel`, headers, { confirm: true, reason: 'Parent asked', loseLead: false });
    const second = await bookDemo(headers, leadId, '2026-12-09');
    expect(second.statusCode).toBe(409);
    expect(second.json().code).toBe('DEMO_ALREADY_EXISTS');
  });

  it('DEMO-03 the demo list filters by status, centre and date', async () => {
    const headers = await as('ADMIN');
    await bookDemo(headers, await newLeadViaForm());
    expect((await api('GET', `/demos?status=BOOKED&centerId=${centerId}&dateFrom=2026-12-01&dateTo=2026-12-31`, headers)).json().total).toBe(1);
    expect((await api('GET', '/demos?status=ATTENDED', headers)).json().total).toBe(0);
  });
});

describe('marking a demo (admin)', () => {
  async function bookedDemo() {
    const headers = await as('ADMIN');
    const leadId = await newLeadViaForm();
    const demo = (await bookDemo(headers, leadId)).json();
    return { headers, leadId, demo };
  }

  it('D-04 cannot be marked before the demo day', async () => {
    const { headers, demo } = await bookedDemo();
    const res = await api('POST', `/demos/${demo.id}/mark`, headers, { outcome: 'ATTENDED' });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('DEMO_NOT_STARTED');
  });

  it('D-04 attended on the demo day moves the lead to DEMO_ATTENDED', async () => {
    const { headers, demo } = await bookedDemo();
    daysLater(4); // 5 Dec
    const res = await api('POST', `/demos/${demo.id}/mark`, headers, { outcome: 'ATTENDED' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ATTENDED' });
    expect(await firstLead()).toMatchObject({ stage: 'DEMO_ATTENDED' });
    expect(await events('DEMO_ATTENDED')).toBe(1);
    expect(await audits('demo.mark')).toBe(1);
  });

  it('D-04 did-not-attend moves the lead to DEMO_NO_SHOW and the demo can be rescheduled', async () => {
    const { headers, demo } = await bookedDemo();
    daysLater(4);
    await api('POST', `/demos/${demo.id}/mark`, headers, { outcome: 'NO_SHOW' });
    expect(await firstLead()).toMatchObject({ stage: 'DEMO_NO_SHOW' });
    const rebook = await api('POST', `/demos/${demo.id}/reschedule`, headers, { centerId, programId, demoDate: '2026-12-12', startTime: '17:00' });
    expect(rebook.statusCode).toBe(200);
    expect(await firstLead()).toMatchObject({ stage: 'DEMO_REQUESTED' });
  });

  it('D-08 marking twice is a 409, not a second change', async () => {
    const { headers, demo } = await bookedDemo();
    daysLater(4);
    await api('POST', `/demos/${demo.id}/mark`, headers, { outcome: 'ATTENDED' });
    const again = await api('POST', `/demos/${demo.id}/mark`, headers, { outcome: 'ATTENDED' });
    expect(again.statusCode).toBe(409);
    expect(await events('DEMO_ATTENDED')).toBe(1);
  });

  it('D-05 changing a mark is an override: it needs confirm and a reason and is audited', async () => {
    const { headers, demo } = await bookedDemo();
    daysLater(4);
    await api('POST', `/demos/${demo.id}/mark`, headers, { outcome: 'NO_SHOW' });
    const refused = await api('POST', `/demos/${demo.id}/mark`, headers, { outcome: 'ATTENDED' });
    expect(refused.statusCode).toBe(422);
    expect(refused.json().code).toBe('CONFIRMATION_REQUIRED');
    const ok = await api('POST', `/demos/${demo.id}/mark`, headers, { outcome: 'ATTENDED', confirm: true, reason: 'Parent confirmed they came' });
    expect(ok.statusCode).toBe(200);
    expect(await firstLead()).toMatchObject({ stage: 'DEMO_ATTENDED' });
    expect(await audits('demo.override')).toBe(1);
  });
});

describe('cancelling a demo', () => {
  it('D-06 "lost demo request": the demo is cancelled and the lead is lost with the reason', async () => {
    const headers = await as('ADMIN');
    const demo = (await bookDemo(headers, await newLeadViaForm())).json();
    expect((await api('POST', `/demos/${demo.id}/cancel`, headers, { reason: 'Does not want to attend', loseLead: true })).statusCode).toBe(400); // needs confirm
    const res = await api('POST', `/demos/${demo.id}/cancel`, headers, { confirm: true, reason: 'Does not want to attend', loseLead: true });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'CANCELLED', cancelReason: 'Does not want to attend' });
    expect(await firstLead()).toMatchObject({ stage: 'LOST', lostReason: 'Does not want to attend' });
    expect(await events('LEAD_LOST')).toBe(1);
    expect(await audits('demo.cancel')).toBe(1);
  });

  it('D-06 a plain cancel sends the lead back to CONTACTED so the demo can be rescheduled', async () => {
    const headers = await as('ADMIN');
    const leadId = await newLeadViaForm();
    const demo = (await bookDemo(headers, leadId)).json();
    await api('POST', `/demos/${demo.id}/cancel`, headers, { confirm: true, reason: 'Clash with exams', loseLead: false });
    expect(await firstLead()).toMatchObject({ stage: 'CONTACTED' });
    expect((await api('POST', `/demos/${demo.id}/reschedule`, headers, { centerId, programId, demoDate: '2026-12-10', startTime: '17:00' })).statusCode).toBe(200);
  });

  it('D-06 only a booked demo can be cancelled', async () => {
    const headers = await as('ADMIN');
    const demo = (await bookDemo(headers, await newLeadViaForm())).json();
    daysLater(4);
    await api('POST', `/demos/${demo.id}/mark`, headers, { outcome: 'ATTENDED' });
    const res = await api('POST', `/demos/${demo.id}/cancel`, headers, { confirm: true, reason: 'Too late', loseLead: false });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('DEMO_NOT_CANCELLABLE');
  });

  it('closing or losing a lead cancels its live demo', async () => {
    const headers = await as('ADMIN');
    const leadId = await newLeadViaForm();
    const demo = (await bookDemo(headers, leadId)).json();
    await api('POST', `/leads/${leadId}/stage`, headers, { stage: 'LOST', reason: 'Not interested' });
    expect((await api('GET', `/demos/${demo.id}`, headers)).json().status).toBe('CANCELLED');
  });
});

describe('stale and lost leads (owner flow: attended, then no response)', () => {
  async function attendedLead() {
    const headers = await as('ADMIN');
    const leadId = await newLeadViaForm();
    const demo = (await bookDemo(headers, leadId)).json();
    daysLater(4); // 5 Dec: demo day
    await api('POST', `/demos/${demo.id}/mark`, headers, { outcome: 'ATTENDED' });
    return { headers, leadId };
  }

  it('L-05 a lead is stale from 14 days without a response, not before', async () => {
    const { headers, leadId } = await attendedLead(); // last response: 5 Dec
    daysLater(4 + 13);
    expect((await api('GET', '/leads?status=stale', headers)).json().total).toBe(0);
    daysLater(4 + 14);
    const stale = (await api('GET', '/leads?status=stale', headers)).json();
    expect(stale.total).toBe(1);
    expect(stale.items[0]).toMatchObject({ id: leadId, stage: 'DEMO_ATTENDED', isStale: true, daysSinceResponse: 14 });
    expect((await api('GET', '/leads?status=active', headers)).json().total).toBe(0);
    expect((await api('GET', '/leads/counts', headers)).json().stale).toBe(1);
  });

  it('L-07 a logged reply resets the stale timer', async () => {
    const { headers, leadId } = await attendedLead();
    daysLater(4 + 14);
    await api('POST', `/leads/${leadId}/activities`, headers, { type: 'WHATSAPP_IN', body: 'Will confirm soon', countsAsResponse: true });
    expect((await api('GET', '/leads?status=stale', headers)).json().total).toBe(0);
  });

  it('L-07 a note that is not a response does not reset the timer', async () => {
    const { headers, leadId } = await attendedLead();
    daysLater(4 + 14);
    await api('POST', `/leads/${leadId}/activities`, headers, { type: 'NOTE', body: 'Tried calling, no answer', countsAsResponse: false });
    expect((await api('GET', '/leads?status=stale', headers)).json().total).toBe(1);
  });

  it('L-06 the nightly job marks a lead lost after 30 days, is idempotent and audited', async () => {
    const { headers, leadId } = await attendedLead();
    daysLater(4 + 29);
    expect(await ctx.container.leadAgeingService.markLost()).toBe(0);
    daysLater(4 + 30);
    expect(await ctx.container.leadAgeingService.markLost()).toBe(1);
    expect(await ctx.container.leadAgeingService.markLost()).toBe(0);
    const lead = (await api('GET', `/leads/${leadId}`, await as('ADMIN'))).json(); // new login: the old session is 30+ days old
    expect(lead).toMatchObject({ stage: 'LOST', lostReason: 'No response for 30 days', isStale: false });
    expect(await audits('lead.auto_lost')).toBe(1);
    expect(await events('LEAD_LOST')).toBe(1);
  });

  it('L-06 the job also cancels a live demo of a lead that never answered', async () => {
    const headers = await as('ADMIN');
    const leadId = await newLeadViaForm();
    const demo = (await bookDemo(headers, leadId, '2026-12-05')).json();
    daysLater(31);
    expect(await ctx.container.leadAgeingService.markLost()).toBe(1);
    expect((await api('GET', `/demos/${demo.id}`, await as('ADMIN'))).json()).toMatchObject({ status: 'CANCELLED', cancelReason: 'No response for 30 days' });
  });

  it('L-06 the job leaves converted, closed and recently active leads alone', async () => {
    const headers = await as('ADMIN');
    const closedId = await newLeadViaForm();
    await api('POST', `/leads/${closedId}/stage`, headers, { stage: 'CLOSED', reason: 'Not interested' });
    await api('POST', '/leads', headers, { source: 'PHONE', parentName: 'Meena S', phone: '9811122233' });
    daysLater(31);
    await api('POST', '/leads', await as('ADMIN'), { source: 'PHONE', parentName: 'Fresh Lead', phone: '9822233344' });
    // only the untouched phone lead (31 days old) is lost; the closed one stays closed; the fresh one stays new
    expect(await ctx.container.leadAgeingService.markLost()).toBe(1);
    expect(await ctx.prisma.lead.count({ where: { stage: 'CLOSED' } })).toBe(1);
    expect(await ctx.prisma.lead.count({ where: { stage: 'NEW' } })).toBe(1);
  });
});

describe('child date of birth and gender (L-11)', () => {
  it('L-11 a date of birth gives the age in months and is stored with the gender', async () => {
    const res = await submitForm({ childAgeMonths: null, childDob: '2022-12-01', childGender: 'FEMALE' }); // exactly 4 years on 1 Dec 2026
    expect(res.statusCode).toBe(202);
    expect(await firstLead()).toMatchObject({ childAgeMonths: 48, childGender: 'FEMALE' });
    const lead = (await api('GET', `/leads/${(await firstLead()).id}`, await as('ADMIN'))).json();
    expect(lead).toMatchObject({ childDob: '2022-12-01', childAgeMonths: 48, childGender: 'FEMALE' });
  });

  it('L-11 refuses a date of birth in the future or older than 15 years', async () => {
    expect((await submitForm({ childDob: '2027-01-01' })).statusCode).toBe(400);
    expect((await submitForm({ childDob: '2005-01-01' })).statusCode).toBe(400);
    expect(await leadCount()).toBe(0);
  });

  it('L-11 editing the date of birth recalculates the age', async () => {
    const headers = await as('ADMIN');
    const leadId = await newLeadViaForm();
    const lead = (await api('GET', `/leads/${leadId}`, headers)).json();
    const res = await api('PATCH', `/leads/${leadId}`, headers, { version: lead.version, childDob: '2021-12-01', childGender: 'MALE' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ childDob: '2021-12-01', childAgeMonths: 60, childGender: 'MALE' });
  });
});

describe('enrolling a lead (L-12)', () => {
  let batchId: string;
  beforeEach(async () => {
    const res = await api('POST', '/batches', await as('ADMIN'), { programId, centerId, name: 'Gamers Tue/Thu', daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00', capacity: 5, validFrom: '2026-12-01' });
    expect(res.statusCode, res.body).toBe(201);
    batchId = res.json().batch.id;
  });
  const enrolBody = (leadId: string | undefined, over: object = {}) => ({
    ...(leadId ? { leadId } : {}),
    child: { firstName: 'Aarav', dob: '2022-03-10', specialNeeds: false },
    guardians: [{ phone: '98765 43210', fullName: 'Priya Raman', relationship: 'GUARDIAN' }],
    consent: { dataProcessing: true, photoVideo: false, whatsapp: false },
    enrolment: { batchId, startDate: '2026-12-01' },
    ...over,
  });
  const enrol = async (leadId: string | undefined, over: object = {}) => ctx.app.inject({ method: 'POST', url: '/api/v1/kids', headers: await as('ADMIN'), payload: enrolBody(leadId, over) });

  it('L-12 enrolling an open lead creates the kid, marks the lead Converted and links them', async () => {
    const leadId = await newLeadViaForm();
    const res = await enrol(leadId);
    expect(res.statusCode, res.body).toBe(201);
    const kid = res.json();
    const lead = (await api('GET', `/leads/${leadId}`, await as('ADMIN'))).json();
    expect(lead.stage).toBe('CONVERTED');
    expect(lead.activities.map((a: { body: string }) => a.body)).toContain(`Enrolled as ${kid.code}.`);
    expect(await ctx.prisma.enrolment.count({ where: { leadId } })).toBe(1);
    expect(await audits('lead.convert')).toBe(1);
    expect(await events('LEAD_CONVERTED')).toBe(1);
    // the kid knows the enquiry it came from (People Management links back to it)
    const detail = (await api('GET', `/kids/${kid.id}`, await as('ADMIN'))).json();
    expect(detail.lead).toEqual({ id: leadId, code: lead.code });
  });

  it('L-12 a lead converts once', async () => {
    const leadId = await newLeadViaForm();
    expect((await enrol(leadId)).statusCode).toBe(201);
    const again = await enrol(leadId, { child: { firstName: 'Meera', dob: '2022-03-10', specialNeeds: false } });
    expect(again.statusCode).toBe(409);
    expect(again.json().code).toBe('LEAD_ALREADY_CONVERTED');
    expect(await ctx.prisma.child.count()).toBe(1);
  });

  it('L-12 a lost lead must be reopened first, and nothing is saved', async () => {
    const leadId = await newLeadViaForm();
    await api('POST', `/leads/${leadId}/stage`, await as('ADMIN'), { stage: 'LOST', reason: 'Not interested' });
    const res = await enrol(leadId);
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('LEAD_NOT_OPEN');
    expect(await ctx.prisma.child.count()).toBe(0);
  });

  it('L-12 a booked demo has to be marked or cancelled before enrolling', async () => {
    const leadId = await newLeadViaForm();
    expect((await bookDemo(await as('ADMIN'), leadId)).statusCode).toBe(201);
    const res = await enrol(leadId);
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('LEAD_HAS_LIVE_DEMO');
  });

  it('L-12 a failed enrolment leaves the lead untouched (one transaction)', async () => {
    const leadId = await newLeadViaForm();
    const res = await enrol(leadId, { child: { firstName: 'Aarav', dob: '2015-03-10', specialNeeds: false } });
    expect(res.statusCode).toBe(422);
    expect((await firstLead()).stage).toBe('NEW');
  });

  it('L-12 an attended lead can be enrolled after the demo day', async () => {
    const leadId = await newLeadViaForm();
    const headers = await as('ADMIN');
    const demo = (await bookDemo(headers, leadId, '2026-12-02')).json();
    daysLater(2);
    expect((await api('POST', `/demos/${demo.id}/mark`, await as('ADMIN'), { outcome: 'ATTENDED' })).statusCode).toBe(200);
    expect((await enrol(leadId)).statusCode).toBe(201);
    expect((await firstLead()).stage).toBe('CONVERTED');
  });
});

describe('the coach of a demo (D-09)', () => {
  let coachId: string;
  beforeEach(async () => {
    coachId = (await ctx.prisma.user.create({ data: { fullName: 'Coach Karthik', phoneE164: '+919840011111', status: 'ACTIVE', roles: { create: [{ role: 'COACH' }] } } })).id;
  });

  it('D-09 lists active coaches and assigns one to a booked demo', async () => {
    await ctx.prisma.user.create({ data: { fullName: 'Suspended Coach', phoneE164: '+919840022222', status: 'SUSPENDED', roles: { create: [{ role: 'COACH' }] } } });
    const headers = await as('ADMIN');
    const coaches = (await api('GET', '/demos/coaches', headers)).json();
    expect(coaches).toEqual([{ id: coachId, fullName: 'Coach Karthik' }]);

    const demo = (await bookDemo(headers, await newLeadViaForm())).json();
    const res = await api('POST', `/demos/${demo.id}/coach`, headers, { coachId });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ coachId, coachName: 'Coach Karthik' });
    expect(await audits('demo.coach')).toBe(1);
    expect((await api('POST', `/demos/${demo.id}/coach`, headers, { coachId: null })).json()).toMatchObject({ coachId: null, coachName: null });
  });

  it('D-09 refuses someone who is not an active coach', async () => {
    const headers = await as('ADMIN');
    const demo = (await bookDemo(headers, await newLeadViaForm())).json();
    const admin = await ctx.prisma.user.findFirstOrThrow({ where: { roles: { some: { role: 'ADMIN' } } } });
    expect((await api('POST', `/demos/${demo.id}/coach`, headers, { coachId: admin.id })).statusCode).toBe(400);
  });

  it('D-09 the coach cannot change once the demo is no longer booked', async () => {
    const headers = await as('ADMIN');
    const demo = (await bookDemo(headers, await newLeadViaForm())).json();
    await api('POST', `/demos/${demo.id}/cancel`, headers, { confirm: true, reason: 'Parent asked', loseLead: false });
    const res = await api('POST', `/demos/${demo.id}/coach`, headers, { coachId });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('DEMO_NOT_BOOKED');
  });

  it('D-09 only admins may assign', async () => {
    const demo = (await bookDemo(await as('ADMIN'), await newLeadViaForm())).json();
    expect((await api('POST', `/demos/${demo.id}/coach`, await as('SUPER_COACH'), { coachId })).statusCode).toBe(403);
  });
});

describe('the coach marks their own demos (D-10)', () => {
  it('sees only the demos given to them, with the number masked; marks them once', async () => {
    const admin = await as('ADMIN');
    await as('COACH');
    const coachUser = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'coach@test.local' } });
    const mine = (await bookDemo(admin, await newLeadViaForm())).json();
    expect((await api('POST', `/demos/${mine.id}/coach`, admin, { coachId: coachUser.id })).statusCode).toBe(200);
    const otherLead = (await api('POST', '/leads', admin, { source: 'PHONE', parentName: 'Meena S', phone: '+91 98111 22233', childName: 'Diya', childAgeMonths: 48 })).json();
    const other = (await bookDemo(admin, otherLead.id ?? otherLead.lead?.id)).json();
    expect(other.id, JSON.stringify(other)).toBeTruthy();
    const coach = await as('COACH');

    const list = (await api('GET', '/demos', coach)).json().items as Array<{ id: string; phoneE164: string }>;
    expect(list.map((d) => d.id)).toEqual([mine.id]);
    expect(list[0]!.phoneE164).not.toBe(mine.phoneE164);

    daysLater(4); // the demo day
    expect((await api('POST', `/demos/${other.id}/mark`, coach, { outcome: 'ATTENDED' })).statusCode).toBe(403);
    const res = await api('POST', `/demos/${mine.id}/mark`, coach, { outcome: 'ATTENDED' });
    expect(res.statusCode, res.body).toBe(200);
    expect((await api('POST', `/demos/${mine.id}/mark`, coach, { outcome: 'NO_SHOW', confirm: true, reason: 'Mistake' })).json().code).toBe('ASK_ADMIN_TO_CHANGE');
    expect((await api('POST', `/demos/${mine.id}/mark`, admin, { outcome: 'NO_SHOW', confirm: true, reason: 'Mistake' })).statusCode).toBe(200);
  });
});

describe('the coaches of the class see and mark its demos (D-11)', () => {
  it('every coach of that class, nobody else, and a replaced coach no longer', async () => {
    const admin = await as('ADMIN');
    const batch = (await api('POST', '/batches', admin, { programId, centerId, name: 'Gamers Sat', daysOfWeek: [6], startTime: '17:00', endTime: '18:00', capacity: 10, validFrom: '2026-12-01' })).json().batch;
    const session = await ctx.prisma.session.findFirstOrThrow({ where: { batchId: batch.id, sessionDate: new Date('2026-12-05') } });
    const makeCoach = async (name: string, phone: string, role?: string) => {
      const email = `${name.toLowerCase()}@test.local`;
      const res = await api('POST', '/coaches', admin, { fullName: name, email, phone });
      expect(res.statusCode, res.body).toBe(201);
      const id = res.json().coach.id as string;
      if (role) expect((await api('POST', '/coach-assignments', admin, { coachId: id, role, sessionIds: [session.id] })).statusCode).toBe(201);
      const { userId } = await ctx.prisma.coach.findUniqueOrThrow({ where: { id } });
      const { passwordHash } = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'admin@test.local' } });
      await ctx.prisma.user.update({ where: { id: userId }, data: { passwordHash, status: 'ACTIVE' } });
      const login = await api('POST', '/auth/login', { origin: WEB_ORIGIN }, { email, password: TEST_PASSWORD });
      expect(login.statusCode, login.body).toBe(200);
      return { id, headers: { cookie: `ls_session=${login.cookies.find((c) => c.name === 'ls_session')!.value}`, origin: WEB_ORIGIN } };
    };
    const ravi = await makeCoach('Ravi', '98400 11111', 'COACH_1');
    const meena = await makeCoach('Meena', '98400 22222', 'COACH_2');
    const other = await makeCoach('Other', '98400 33333');
    const demo = (await bookDemo(admin, await newLeadViaForm())).json();
    expect(demo.coachId).toBeNull(); // nobody gave it to anyone
    expect(demo.classCoaches.map((c: { fullName: string }) => c.fullName)).toEqual(['Meena', 'Ravi']);

    const seen = async (coach: { headers: Record<string, string> }) => ((await api('GET', '/demos', coach.headers)).json().items as { id: string }[]).map((d) => d.id);
    expect(await seen(ravi)).toEqual([demo.id]);
    expect(await seen(meena)).toEqual([demo.id]);
    expect(await seen(other)).toEqual([]);
    expect((await api('GET', '/demos', await as('SUPER_COACH'))).json().items[0].classCoaches).toHaveLength(2);

    // Meena is replaced: her place in the class, and its demo, are gone for her.
    await ctx.prisma.coachAssignment.updateMany({ where: { sessionId: session.id, coachId: meena.id }, data: { status: 'REMOVED', removedAt: new Date() } });
    expect(await seen(meena)).toEqual([]);

    daysLater(4); // the demo day
    expect((await api('POST', `/demos/${demo.id}/mark`, other.headers, { outcome: 'ATTENDED' })).statusCode).toBe(403);
    expect((await api('POST', `/demos/${demo.id}/mark`, meena.headers, { outcome: 'ATTENDED' })).statusCode).toBe(403);
    const marked = await api('POST', `/demos/${demo.id}/mark`, ravi.headers, { outcome: 'ATTENDED' });
    expect(marked.statusCode, marked.body).toBe(200);
    expect(await firstLead()).toMatchObject({ stage: 'DEMO_ATTENDED' });
  });
});

describe('a demo whose own class has no coach (D-11)', () => {
  it('reaches the coaches of that location, and nobody from another', async () => {
    const admin = await as('ADMIN');
    const batchAt = async (center: string, name: string, days: number[]) => (await api('POST', '/batches', admin, { programId, centerId: center, name, daysOfWeek: days, startTime: '17:00', endTime: '18:00', capacity: 10, validFrom: '2026-12-01' })).json().batch.id as string;
    const otherCentre = (await ctx.prisma.center.create({ data: { name: 'Elsewhere', address: '1 Far Road, Chennai' } })).id;
    await batchAt(centerId, 'Demo class', [6]); // no coach
    const here = await batchAt(centerId, 'Same place', [1]);
    const there = await batchAt(otherCentre, 'Other place', [1]);
    const coachOf = async (name: string, phone: string, batchId: string) => {
      const res = await api('POST', '/coaches', admin, { fullName: name, email: `${name.toLowerCase()}@test.local`, phone });
      expect(res.statusCode, res.body).toBe(201);
      const session = await ctx.prisma.session.findFirstOrThrow({ where: { batchId, sessionDate: new Date('2026-12-07') } });
      expect((await api('POST', '/coach-assignments', admin, { coachId: res.json().coach.id, role: 'COACH_1', sessionIds: [session.id] })).statusCode).toBe(201);
    };
    await coachOf('Local', '98400 44444', here);
    await coachOf('Faraway', '98400 55555', there);
    const demo = (await bookDemo(admin, await newLeadViaForm())).json();
    expect(demo.classCoaches.map((c: { fullName: string }) => c.fullName)).toEqual(['Local']);

    // On approved leave that day, the coach is not coming.
    const local = await ctx.prisma.coach.findFirstOrThrow({ where: { user: { fullName: 'Local' } } });
    const day = new Date(`${demo.demoDate}T00:00:00Z`);
    await ctx.prisma.coachLeave.create({ data: { coachId: local.id, dateFrom: day, dateTo: day, reason: 'Away', status: 'APPROVED' } });
    expect((await api('GET', `/demos/${demo.id}`, admin)).json().classCoaches).toEqual([]);
  });
});

describe('R2-01 a coach reads only their own demo, with the number masked', () => {
  const MASK = /^\+91 ••••• •\d{4}$/;
  async function coachBHeaders() {
    await createUser(ctx.prisma, 'COACH', 'coach-b@test.local');
    const res = await api('POST', '/auth/login', { origin: WEB_ORIGIN }, { email: 'coach-b@test.local', password: TEST_PASSWORD });
    return { cookie: `ls_session=${res.cookies.find((c) => c.name === 'ls_session')!.value}`, origin: WEB_ORIGIN };
  }
  async function demoForCoachA() {
    const admin = await as('ADMIN');
    const coachA = await as('COACH');
    const coachUser = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'coach@test.local' } });
    const demo = (await bookDemo(admin, await newLeadViaForm())).json();
    expect((await api('POST', `/demos/${demo.id}/coach`, admin, { coachId: coachUser.id })).statusCode).toBe(200);
    return { admin, coachA, demo: demo as { id: string; phoneE164: string } };
  }

  it('GET /demos/:id: coach B gets 404 for coach A\'s demo, the same as for an unknown id', async () => {
    const { demo } = await demoForCoachA();
    const coachB = await coachBHeaders();
    const res = await api('GET', `/demos/${demo.id}`, coachB);
    expect(res.statusCode).toBe(404);
    expect(res.body).not.toContain('98765');
    const unknown = await api('GET', `/demos/${crypto.randomUUID()}`, coachB);
    expect(unknown.statusCode).toBe(404);
    expect(res.json().code).toBe(unknown.json().code);
  });

  it('GET /demos/:id: coach A reads their own demo with the parent phone masked', async () => {
    const { coachA, demo } = await demoForCoachA();
    const res = await api('GET', `/demos/${demo.id}`, coachA);
    expect(res.statusCode).toBe(200);
    expect(res.json().id).toBe(demo.id);
    expect(res.json().phoneE164).toMatch(MASK);
    expect(res.body).not.toContain('+919876543210');
  });

  it('GET /demos/:id: Admin and Super Coach read any demo with the full phone; Parent gets 403', async () => {
    const { admin, demo } = await demoForCoachA();
    for (const headers of [admin, await as('SUPER_COACH')]) {
      const res = await api('GET', `/demos/${demo.id}`, headers);
      expect(res.statusCode).toBe(200);
      expect(res.json().phoneE164).toBe('+919876543210');
    }
    expect((await api('GET', `/demos/${demo.id}`, await as('PARENT'))).statusCode).toBe(403);
  });

  it('POST /demos/:id/mark: the coach\'s answer has the parent phone masked; the Admin\'s is full', async () => {
    const { admin, coachA, demo } = await demoForCoachA();
    daysLater(4); // the demo day
    const marked = await api('POST', `/demos/${demo.id}/mark`, coachA, { outcome: 'ATTENDED' });
    expect(marked.statusCode, marked.body).toBe(200);
    expect(marked.json().phoneE164).toMatch(MASK);
    expect(marked.body).not.toContain('+919876543210');
    const changed = await api('POST', `/demos/${demo.id}/mark`, admin, { outcome: 'NO_SHOW', confirm: true, reason: 'Mistake' });
    expect(changed.json().phoneE164).toBe('+919876543210');
  });
});
