import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DOCUMENT_HEADER_REASON, MemoryWhatsappCloudApi } from '../src/integrations/whatsapp-cloud.js';
import { PrismaWhatsappRepository } from '../src/modules/whatsapp/whatsapp.repository.js';
import { FakeClock } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

const cloud = new MemoryWhatsappCloudApi();
// 5 Dec 2026, 10:00 IST.
const clock = new FakeClock(new Date('2026-12-05T04:30:00Z'));
const at = (isoDate: string, hhmm = '10:00') => new Date(new Date(`${isoDate}T${hhmm}:00+05:30`).getTime());
let ctx: TestContext;
let admin: string;
let arjun: string;
let kavin: string;
let diya: string;
let batchId: string;
let programId: string;

const api = (method: 'GET' | 'PUT' | 'POST', url: string, payload?: unknown, cookie = admin) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: { cookie, origin: WEB_ORIGIN }, ...(payload !== undefined ? { payload: payload as object } : {}) });

const T = (name: string, body: string) => ({ metaId: name, name, language: 'en', category: 'UTILITY', status: 'APPROVED', body, rejectedReason: null });
const RECEIPT = T('payment_receipt', 'Hi {{1}}, we received Rs {{2}} for {{3}} ({{4}}). Receipt {{5}}.');
const WELCOME = T('pack_active', "{{1}}'s pack is active: {{2}}, {{3}}. First class {{4}}.");
const DUE = T('fee_due', "Hi {{1}}, {{2}}'s {{3}} fee is due on {{4}}.");
const OVERDUE = T('fee_overdue', "Hi {{1}}, {{2}}'s fee is {{3}} days overdue.");

const enable = (key: string, templateName: string, sources: string[], offsetDays?: number) =>
  api('PUT', `/whatsapp/automations/${key}`, { enabled: true, templateName, language: 'en', params: sources.map((source) => ({ source })), ...(offsetDays !== undefined ? { offsetDays } : {}) });
const pay = (childId: string, from: string, to: string) =>
  api('POST', '/payments', { childId, programId, periodFrom: from, periodTo: to, amountInr: 3000, method: 'UPI', paidOn: '2026-12-05' });
const runEvents = () => ctx.container.whatsappAutomationService.runEvents();
const runDaily = () => {
  // Each test is a fresh day for the once-a-day check.
  (ctx.container.whatsappAutomationService as unknown as { lastDaily: string | null }).lastDaily = null;
  return ctx.container.whatsappAutomationService.runDaily();
};
const queued = (automation: string) => ctx.prisma.whatsappMessage.findMany({ where: { automation: automation as never }, orderBy: { phoneE164: 'asc' } });

async function kid(name: string, parent: string, phone: string, optIn: boolean, start: string): Promise<string> {
  const user = await ctx.prisma.user.create({ data: { email: `${name.toLowerCase()}@parents.test`, fullName: parent, passwordHash: 'x', status: 'ACTIVE' } });
  const p = await ctx.prisma.parent.create({ data: { userId: user.id, fullName: parent, phoneE164: phone, relationship: 'MOTHER', whatsappOptIn: optIn } });
  const child = await ctx.prisma.child.create({ data: { code: `LS-KID-${name}`, firstName: name, dob: new Date('2018-01-01') } });
  await ctx.prisma.guardianship.create({ data: { parentId: p.id, childId: child.id, isPrimary: true } });
  await ctx.prisma.enrolment.create({
    data: { childId: child.id, batchId, programId, startDate: new Date(start), firstSessionDate: new Date(start), baseEndDate: new Date('2027-12-31'), endDate: new Date('2027-12-31'), sessionsTotal: 48, activatedBy: user.id },
  });
  return child.id;
}

beforeAll(async () => {
  ctx = await createTestContext({}, { whatsappCloud: cloud, clock });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});
beforeEach(async () => {
  clock.current = at('2026-12-05');
  await resetDatabase(ctx.prisma);
  cloud.reset();
  cloud.templates = [RECEIPT, WELCOME, DUE, OVERDUE];
  admin = await loginAs(ctx, 'ADMIN');
  await api('PUT', '/whatsapp/connection', { phoneNumberId: '1234567890123', wabaId: '9876543210987', accessToken: 'EAAG-test-access-token-0123456789', appSecret: 'app-secret-0123456789abcdef' });
  await api('POST', '/whatsapp/templates/sync');
  const center = await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: 'Chennai' } });
  programId = (await ctx.prisma.program.create({ data: { name: 'Football', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 160, defaultSessionsTotal: 24 } })).id;
  batchId = (await ctx.prisma.batch.create({ data: { programId, centerId: center.id, name: 'Football KK', daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00', capacity: 12, validFrom: new Date('2026-01-01') } })).id;
  arjun = await kid('Arjun', 'Priya S', '+919840000001', true, '2026-10-01');
  kavin = await kid('Kavin', 'Ravi K', '+919840000002', true, '2026-12-01');
  diya = await kid('Diya', 'Sunita R', '+919840000003', false, '2026-10-01');
});

describe('WhatsApp demo messages', () => {
  const DEMO = T('demo_booked', "Hi {{1}}, {{2}}'s demo is on {{3}} at {{4}}, {{5}}.");
  const SOURCES = ['parent_name', 'kid_name', 'demo_date', 'demo_time', 'location'];
  const book = async (phone: string, consent: boolean, date: string) => {
    const lead = await ctx.prisma.lead.create({
      data: { code: `ENQ-${phone.slice(-4)}`, source: 'WALK_IN', parentName: 'Meena', phoneE164: phone, childName: 'Isha', childAgeMonths: 96, lastResponseAt: clock.current, whatsappConsentAt: consent ? clock.current : null },
    });
    const center = await ctx.prisma.center.findFirstOrThrow();
    const res = await api('POST', '/demos', { leadId: lead.id, centerId: center.id, programId, demoDate: date, startTime: '17:00' });
    expect(res.statusCode, res.body).toBe(201);
    return { lead: lead.id, demo: res.json().id as string, centerId: center.id };
  };

  it('a booked demo and each new date send once, only to an enquiry that agreed', async () => {
    clock.current = new Date();
    admin = await loginAs(ctx, 'ADMIN');
    cloud.templates = [DEMO];
    await api('POST', '/whatsapp/templates/sync');
    for (const key of ['DEMO_BOOKED', 'DEMO_RESCHEDULED']) expect((await enable(key, 'demo_booked', SOURCES)).statusCode).toBe(200);

    const yes = await book('+919840000011', true, '2030-01-01');
    await book('+919840000012', false, '2030-01-01');
    expect(await runEvents()).toBe(1);
    const [first] = await queued('DEMO_BOOKED');
    expect(first).toMatchObject({ phoneE164: '+919840000011', leadId: yes.lead, parentId: null, params: ['Meena', 'Isha', 'Tue 1 Jan', '5:00 PM', 'KK Nagar'] });
    expect(await runEvents()).toBe(0);

    const moved = await api('POST', `/demos/${yes.demo}/reschedule`, { centerId: yes.centerId, programId, demoDate: '2030-01-03', startTime: '18:00' });
    expect(moved.statusCode, moved.body).toBe(200);
    expect(await runEvents()).toBe(1);
    expect((await queued('DEMO_RESCHEDULED'))[0]?.params).toEqual(['Meena', 'Isha', 'Thu 3 Jan', '6:00 PM', 'KK Nagar']);
    // Checked again just before sending: the enquiry's consent counts.
    const consent = await new PrismaWhatsappRepository(ctx.prisma).consentNow([first!.id]);
    expect(consent.get(first!.id)?.whatsappOptIn).toBe(true);
  });
});

describe('WhatsApp values for a template sent from the Inbox', () => {
  const chatWith = async (phone: string) =>
    (await ctx.prisma.whatsappMessage.create({ data: { direction: 'INBOUND', status: 'RECEIVED', kind: 'TEXT', phoneE164: phone, body: 'Hi' } })).id;
  const values = async (id: string, cookie = admin) => api('GET', `/whatsapp/chats/${id}/values`, undefined, cookie);

  it('a kid: class, last payment and due date; the parent’s other enquiry with its demo stays apart', async () => {
    await pay(arjun, '2026-10', '2026-12');
    const lead = await ctx.prisma.lead.create({ data: { code: 'ENQ-7001', source: 'WALK_IN', parentName: 'Priya S', phoneE164: '+919840000001', childName: 'Isha', childAgeMonths: 96, lastResponseAt: clock.current } });
    const center = await ctx.prisma.center.findFirstOrThrow();
    await ctx.prisma.demoBooking.create({ data: { code: 'DEMO-7001', leadId: lead.id, centerId: center.id, programId, demoDate: new Date('2026-12-29'), startTime: '13:00', childName: 'Isha', childAgeMonths: 96 } });
    const res = await values(await chatWith('+919840000001'));
    expect(res.statusCode, res.body).toBe(200);
    const [kidEntry, enquiry, ...rest] = res.json().items;
    expect(rest).toEqual([]);
    expect(kidEntry).toMatchObject({ name: 'Arjun', enquiry: false, values: { parent_name: 'Priya S', kid_name: 'Arjun', program: 'Football', location: 'KK Nagar', class_days: 'Tue, Thu 5:00 PM', first_class: '1 Oct', amount_paid: '3,000', paid_on: '5 Dec', due_date: '1 Jan' } });
    expect(kidEntry.values.receipt_no).toBeTruthy();
    expect(kidEntry.values).not.toHaveProperty('demo_date');
    expect(kidEntry.values).not.toHaveProperty('days_overdue');
    expect(enquiry).toMatchObject({ name: 'Isha', enquiry: true, values: { kid_name: 'Isha', demo_date: 'Tue 29 Dec', demo_time: '1:00 PM', location: 'KK Nagar' } });
    expect(enquiry.values).not.toHaveProperty('receipt_no');
  });

  it('never paid: due from the start date; an unknown number has nothing; only the Admin may ask', async () => {
    const id = await chatWith('+919840000002');
    expect((await values(id)).json().items[0].values).toMatchObject({ kid_name: 'Kavin', due_date: '1 Dec', days_overdue: '4' });
    expect((await values(await chatWith('+919840000099'))).json()).toEqual({ items: [] });
    expect((await values(id, await loginAs(ctx, 'COACH'))).statusCode).toBe(403);
  });
});

describe('WhatsApp automations', () => {
  it('all start off: nothing is sent for a payment', async () => {
    const list = (await api('GET', '/whatsapp/automations')).json().items;
    expect(list.map((a: { key: string; enabled: boolean }) => [a.key, a.enabled])).toEqual([
      ['PAYMENT_RECEIPT', false], ['PACK_ACTIVATED', false], ['FEE_DUE_REMINDER', false], ['FEE_OVERDUE', false], ['DEMO_BOOKED', false], ['DEMO_RESCHEDULED', false],
    ]);
    expect((await pay(arjun, '2026-12', '2026-12')).statusCode).toBe(201);
    expect(await runEvents()).toBe(0);
  });

  it('payment receipt: only payments after it was turned on, once, to parents with consent', async () => {
    await pay(arjun, '2026-10', '2026-11'); // before: never sent
    // Events are stamped by the database clock, so this test runs on real time.
    await new Promise((done) => setTimeout(done, 20));
    clock.current = new Date();
    admin = await loginAs(ctx, 'ADMIN'); // the session from the earlier clock has expired
    const on = await enable('PAYMENT_RECEIPT', 'payment_receipt', ['parent_name', 'amount_paid', 'kid_name', 'period', 'receipt_no']);
    expect(on.statusCode, on.body).toBe(200);
    await new Promise((done) => setTimeout(done, 20));
    await pay(arjun, '2027-01', '2027-03');
    await pay(diya, '2027-01', '2027-01'); // Sunita has no consent
    expect(await runEvents()).toBe(1);
    expect(await runEvents()).toBe(0);
    await ctx.container.whatsappService.processQueue();
    expect(cloud.sent).toEqual([
      expect.objectContaining({ to: '+919840000001', name: 'payment_receipt', bodyParams: ['Priya S', '3,000', 'Arjun', 'Jan–Mar 2027', expect.stringMatching(/^LS-RCPT-2627-000\d$/)] }),
    ]);
    const list = (await api('GET', '/whatsapp/automations')).json().items;
    expect(list[0].last30).toMatchObject({ sent: 1 });
  });

  it('payment receipt with a PDF header: the receipt goes attached, and only this automation can use the template', async () => {
    await new Promise((done) => setTimeout(done, 20));
    clock.current = new Date();
    admin = await loginAs(ctx, 'ADMIN');
    cloud.templates = [{ ...T('fee_receipt_pdf', "Hi {{1}}, {{2}}'s plan is {{3}}, and it starts on {{4}}. Receipt {{5}}."), unsupportedReason: DOCUMENT_HEADER_REASON }];
    await api('POST', '/whatsapp/templates/sync');
    const values = ['parent_name', 'kid_name', 'paid_for', 'start_date', 'receipt_no'];
    expect((await enable('PACK_ACTIVATED', 'fee_receipt_pdf', ['parent_name', 'kid_name', 'program', 'batch', 'first_class'])).json().code).toBe('TEMPLATE_UNSUPPORTED');
    const on = await enable('PAYMENT_RECEIPT', 'fee_receipt_pdf', values);
    expect(on.statusCode, on.body).toBe(200);
    await new Promise((done) => setTimeout(done, 20));
    await pay(arjun, '2027-01', '2027-03');
    expect(await runEvents()).toBe(1);
    await ctx.container.whatsappService.processQueue();
    expect(cloud.sent).toEqual([
      expect.objectContaining({ to: '+919840000001', name: 'fee_receipt_pdf', bodyParams: ['Priya S', 'Arjun', 'Football', '1 Oct 2026', expect.stringMatching(/^LS-RCPT-/)] }),
    ]);
    const file = cloud.sent[0]!.document!;
    expect(file.fileName).toMatch(/^LS-RCPT-2627-\d{4}\.pdf$/);
    expect(file.data.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('pack activated: sent for an active pack, not for one still pending payment', async () => {
    await enable('PACK_ACTIVATED', 'pack_active', ['kid_name', 'program', 'class_days', 'first_class']);
    clock.advanceMinutes(1);
    const [active] = await ctx.prisma.enrolment.findMany({ where: { childId: kavin } });
    await ctx.prisma.enrolment.update({ where: { id: (await ctx.prisma.enrolment.findFirstOrThrow({ where: { childId: arjun } })).id }, data: { status: 'PENDING' } });
    const pending = await ctx.prisma.enrolment.findFirstOrThrow({ where: { childId: arjun } });
    for (const e of [active!, pending]) await ctx.prisma.domainEvent.create({ data: { type: 'ENROLMENT_ACTIVATED', payload: { enrolmentId: e.id, childId: e.childId }, createdAt: clock.now() } });
    expect(await runEvents()).toBe(1);
    const [m] = await queued('PACK_ACTIVATED');
    expect(m!.params).toEqual(['Kavin', 'Football', 'Tue, Thu 5:00 PM', '1 Dec']);
  });

  it('fee due reminder: N days before the due date, once, from 9 AM', async () => {
    await pay(arjun, '2026-10', '2026-12'); // paid until 31 Dec: due 1 Jan
    await enable('FEE_DUE_REMINDER', 'fee_due', ['parent_name', 'kid_name', 'program', 'due_date'], 3);
    clock.current = at('2026-12-28');
    expect(await runDaily()).toBe(0); // 4 days before
    clock.current = at('2026-12-29', '08:30');
    expect(await runDaily()).toBe(0); // before 9 AM
    clock.current = at('2026-12-29');
    expect(await runDaily()).toBe(1);
    expect(await runDaily()).toBe(0); // same due date: never twice
    const [m] = await queued('FEE_DUE_REMINDER');
    expect(m).toMatchObject({ phoneE164: '+919840000001', params: ['Priya S', 'Arjun', 'Football', '1 Jan'] });
  });

  it('overdue alert: N days after the due date; kids already late when it was turned on are not flooded', async () => {
    await pay(arjun, '2026-10', '2026-10'); // due 1 Nov: its alert day (9 Nov) was before it was turned on
    await enable('FEE_OVERDUE', 'fee_overdue', ['parent_name', 'kid_name', 'days_overdue'], 8);
    clock.current = at('2026-12-10'); // Kavin: started 1 Dec, never paid, 9 days
    expect(await runDaily()).toBe(1);
    const [m] = await queued('FEE_OVERDUE');
    expect(m).toMatchObject({ phoneE164: '+919840000002', params: ['Ravi K', 'Kavin', '9'] });
    expect(await runDaily()).toBe(0); // not repeated
  });

  it('a template Meta paused holds the messages back until it can be used again', async () => {
    await enable('PACK_ACTIVATED', 'pack_active', ['kid_name', 'program', 'class_days', 'first_class']);
    clock.advanceMinutes(1);
    const e = await ctx.prisma.enrolment.findFirstOrThrow({ where: { childId: kavin } });
    await ctx.prisma.domainEvent.create({ data: { type: 'ENROLMENT_ACTIVATED', payload: { enrolmentId: e.id, childId: e.childId }, createdAt: clock.now() } });
    const setStatus = (status: 'PAUSED' | 'APPROVED') => ctx.prisma.whatsappTemplate.updateMany({ where: { name: 'pack_active' }, data: { status } });
    await setStatus('PAUSED');
    expect(await runEvents()).toBe(0);
    await setStatus('APPROVED');
    expect(await runEvents()).toBe(1);
  });

  it('a value we have no data for: not sent, kept as failed with the reason, and sent later once the data is there', async () => {
    await pay(arjun, '2026-10', '2026-12'); // due 1 Jan
    await enable('FEE_DUE_REMINDER', 'fee_due', ['parent_name', 'kid_name', 'academy_phone', 'due_date'], 3);
    clock.current = at('2026-12-29');
    expect(await runDaily()).toBe(0);
    expect(await runDaily()).toBe(0); // recorded once
    expect(await queued('FEE_DUE_REMINDER')).toEqual([expect.objectContaining({ status: 'FAILED', errorCode: 'MISSING_DATA', errorText: 'Not sent: no academy phone for this parent.' })]);
    await ctx.prisma.appSetting.create({ data: { key: 'academy_profile', value: JSON.stringify({ name: 'Little Spartans', phone: '+91 44 1234 5678' }), updatedBy: (await ctx.prisma.user.findFirstOrThrow()).id } });
    clock.current = at('2026-12-30');
    expect(await runDaily()).toBe(1);
    const sent = (await queued('FEE_DUE_REMINDER')).find((m) => m.status === 'QUEUED');
    expect(sent!.params).toEqual(['Priya S', 'Arjun', '+91 44 1234 5678', '1 Jan']);
  });

  it('due amount is not offered, is refused, and an automation saved with it earlier stays quiet', async () => {
    const list = (await api('GET', '/whatsapp/automations')).json().items as { sources: string[] }[];
    expect(list.flatMap((a) => a.sources)).not.toContain('due_amount');
    expect((await enable('FEE_DUE_REMINDER', 'fee_due', ['parent_name', 'kid_name', 'due_amount', 'due_date'])).json().code).toBe('TEMPLATE_PARAMS');
    await pay(arjun, '2026-10', '2026-12');
    await enable('FEE_DUE_REMINDER', 'fee_due', ['parent_name', 'kid_name', 'program', 'due_date'], 3);
    await ctx.prisma.whatsappAutomation.update({ where: { key: 'FEE_DUE_REMINDER' }, data: { params: [{ source: 'parent_name' }, { source: 'kid_name' }, { source: 'due_amount' }, { source: 'due_date' }] } });
    clock.current = at('2026-12-29');
    expect(await runDaily()).toBe(0);
    expect(await queued('FEE_DUE_REMINDER')).toEqual([]);
  });

  it('checks: template, values, days and who may change them', async () => {
    expect((await api('PUT', '/whatsapp/automations/PAYMENT_RECEIPT', { enabled: true, params: [] })).json().code).toBe('TEMPLATE_REQUIRED');
    expect((await enable('PAYMENT_RECEIPT', 'payment_receipt', ['parent_name', 'due_date', 'kid_name', 'period', 'receipt_no'])).json().code).toBe('TEMPLATE_PARAMS');
    expect((await enable('PAYMENT_RECEIPT', 'payment_receipt', ['parent_name'])).json().code).toBe('TEMPLATE_PARAMS');
    expect((await enable('FEE_OVERDUE', 'fee_overdue', ['parent_name', 'kid_name', 'days_overdue'], 3)).json().code).toBe('AUTOMATION_DAYS');
    const coach = await loginAs(ctx, 'SUPER_COACH');
    expect((await api('PUT', '/whatsapp/automations/PAYMENT_RECEIPT', { enabled: false }, coach)).statusCode).toBe(403);
  });
});
