import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryWhatsappCloudApi } from '../src/integrations/whatsapp-cloud.js';
import { todayIst } from '../src/lib/time-ist.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

const cloud = new MemoryWhatsappCloudApi();
let ctx: TestContext;
let admin: string;
let kkNagar: string;
let annaNagar: string;
let batchKK: string;

const api = (method: 'GET' | 'PUT' | 'POST', url: string, payload?: unknown, cookie = admin) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: { cookie, origin: WEB_ORIGIN }, ...(payload !== undefined ? { payload: payload as object } : {}) });

const FEE_DUE = { metaId: '11', name: 'fee_due_reminder', language: 'en', category: 'UTILITY', status: 'APPROVED', body: "Hi {{1}}, {{2}}'s fee of Rs {{3}} is due on {{4}}.", rejectedReason: null };
const PROMO = { metaId: '12', name: 'summer_camp', language: 'en', category: 'MARKETING', status: 'PENDING', body: 'Camp for {{1}}!', rejectedReason: null };
const FEE_PARAMS = [{ source: 'parent_name' }, { source: 'kid_name' }, { source: 'due_amount' }, { source: 'due_date' }];

const month = () => todayIst(new Date()).slice(0, 7);

async function family(name: string, phone: string, optIn: boolean, kids: Array<{ name: string; batchId: string }>) {
  const user = await ctx.prisma.user.create({ data: { email: `${name.toLowerCase().replace(/\W/g, '')}@test.local`, fullName: name, passwordHash: 'x', status: 'ACTIVE' } });
  const parent = await ctx.prisma.parent.create({ data: { userId: user.id, fullName: name, phoneE164: phone, relationship: 'MOTHER', whatsappOptIn: optIn } });
  const ids: string[] = [];
  for (const k of kids) {
    const child = await ctx.prisma.child.create({ data: { code: `LS-KID-${Math.floor(Math.random() * 1e8)}`, firstName: k.name, dob: new Date('2018-01-01') } });
    await ctx.prisma.guardianship.create({ data: { parentId: parent.id, childId: child.id, isPrimary: true } });
    const batch = await ctx.prisma.batch.findUniqueOrThrow({ where: { id: k.batchId } });
    await ctx.prisma.enrolment.create({
      data: {
        childId: child.id, batchId: k.batchId, programId: batch.programId,
        startDate: new Date(`${month()}-01`), firstSessionDate: new Date(`${month()}-01`), baseEndDate: new Date('2030-01-01'), endDate: new Date('2030-01-01'), sessionsTotal: 24,
        activatedBy: user.id,
      },
    });
    ids.push(child.id);
  }
  return ids;
}

beforeAll(async () => {
  ctx = await createTestContext({}, { whatsappCloud: cloud });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  cloud.reset();
  cloud.templates = [FEE_DUE, PROMO];
  admin = await loginAs(ctx, 'ADMIN');
  await api('PUT', '/whatsapp/connection', { phoneNumberId: '1234567890123', wabaId: '9876543210987', accessToken: 'EAAG-test-access-token-0123456789', appSecret: 'app-secret-0123456789abcdef' });
  await api('POST', '/whatsapp/templates/sync');

  kkNagar = (await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: 'Chennai' } })).id;
  annaNagar = (await ctx.prisma.center.create({ data: { name: 'Anna Nagar', address: 'Chennai' } })).id;
  const program = await ctx.prisma.program.create({ data: { name: 'Football', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 160, defaultSessionsTotal: 24 } });
  const batch = (centerId: string, name: string) =>
    ctx.prisma.batch.create({ data: { programId: program.id, centerId, name, daysOfWeek: [1, 3], startTime: '17:00', endTime: '18:00', capacity: 12, validFrom: new Date('2026-01-01') } });
  batchKK = (await batch(kkNagar, 'Football KK')).id;
  const batchAnna = (await batch(annaNagar, 'Football Anna')).id;

  await family('Priya S', '+919840000001', true, [{ name: 'Arjun', batchId: batchKK }, { name: 'Meera', batchId: batchKK }]);
  const [kavin] = await family('Ravi K', '+919840000002', true, [{ name: 'Kavin', batchId: batchKK }]);
  await family('Sunita R', '+919840000003', false, [{ name: 'Diya', batchId: batchAnna }]);
  // Ravi has paid for this month.
  const m = month();
  const last = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0));
  await ctx.prisma.payment.create({
    data: { receiptNo: 'LS-RCPT-TEST-1', childId: kavin!, periodFrom: new Date(`${m}-01`), periodTo: last, amountInr: 3000, method: 'CASH', paidOn: new Date(`${m}-01`), createdBy: (await ctx.prisma.user.findFirstOrThrow()).id },
  });
});

describe('WhatsApp templates', () => {
  it('sync copies Meta’s templates with their status and the number of values', async () => {
    const res = await api('GET', '/whatsapp/templates');
    expect(res.json().items).toEqual([
      expect.objectContaining({ name: 'fee_due_reminder', status: 'APPROVED', paramCount: 4 }),
      expect.objectContaining({ name: 'summer_camp', status: 'PENDING', paramCount: 1 }),
    ]);
  });

  it('a template deleted in Meta leaves our list on the next sync', async () => {
    cloud.templates = [FEE_DUE];
    const res = await api('POST', '/whatsapp/templates/sync');
    expect(res.json().items.map((t: { name: string }) => t.name)).toEqual(['fee_due_reminder']);
  });
});

describe('WhatsApp campaigns', () => {
  it('previews who gets it: one message per parent, parents without consent left out', async () => {
    const all = (await api('POST', '/whatsapp/campaigns/preview', { audience: { kidStatus: 'ACTIVE' } })).json();
    expect(all).toMatchObject({ recipients: 2, skippedNoConsent: 1 });
    const anna = (await api('POST', '/whatsapp/campaigns/preview', { audience: { centerId: annaNagar, kidStatus: 'ACTIVE' } })).json();
    expect(anna).toMatchObject({ recipients: 0, skippedNoConsent: 1 });
    const notPaid = (await api('POST', '/whatsapp/campaigns/preview', { audience: { kidStatus: 'ACTIVE', fee: 'not_paid' }, params: FEE_PARAMS })).json();
    expect(notPaid).toMatchObject({ recipients: 1, sample: { parentName: 'Priya S', values: ['Priya S', 'Arjun and Meera', expect.any(String), expect.any(String)] } });
  });

  it('send now: queues one message per parent with their own values, and the sender sends it', async () => {
    const res = await api('POST', '/whatsapp/campaigns', { name: 'Fee due', audience: { centerId: kkNagar, kidStatus: 'ACTIVE', fee: 'not_paid' }, templateName: 'fee_due_reminder', language: 'en', params: FEE_PARAMS });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'SENDING', recipientCount: 1, skippedCount: 0, audienceLabel: 'KK Nagar · Active kids · Fee not paid this month', counts: { queued: 1 } });
    await ctx.container.whatsappService.processQueue();
    expect(cloud.sent).toEqual([expect.objectContaining({ to: '+919840000001', name: 'fee_due_reminder', bodyParams: ['Priya S', 'Arjun and Meera', expect.any(String), expect.any(String)] })]);
    const list = (await api('GET', '/whatsapp/campaigns')).json().items;
    expect(list[0]).toMatchObject({ status: 'COMPLETED', counts: { sent: 1, queued: 0 } });
  });

  it('a scheduled campaign waits for its time, then starts once', async () => {
    const at = new Date(Date.now() + 3_600_000).toISOString();
    const c = (await api('POST', '/whatsapp/campaigns', { name: 'Holiday', audience: { kidStatus: 'ACTIVE' }, templateName: 'fee_due_reminder', language: 'en', params: FEE_PARAMS, scheduledAt: at })).json();
    expect(c).toMatchObject({ status: 'SCHEDULED', recipientCount: 0 });
    expect(await ctx.container.whatsappCampaignService.startDue()).toBe(0);
    await ctx.prisma.whatsappCampaign.update({ where: { id: c.id }, data: { scheduledAt: new Date(Date.now() - 1000) } });
    expect(await ctx.container.whatsappCampaignService.startDue()).toBe(1);
    expect(await ctx.container.whatsappCampaignService.startDue()).toBe(0);
    expect(await ctx.prisma.whatsappMessage.count({ where: { campaignId: c.id } })).toBe(2);
  });

  it('cancel: a scheduled campaign never starts; a second cancel is refused', async () => {
    const at = new Date(Date.now() + 3_600_000).toISOString();
    const c = (await api('POST', '/whatsapp/campaigns', { name: 'Holiday', audience: { kidStatus: 'ACTIVE' }, templateName: 'fee_due_reminder', language: 'en', params: FEE_PARAMS, scheduledAt: at })).json();
    const cancelled = await api('POST', `/whatsapp/campaigns/${c.id}/cancel`, { confirm: true, reason: 'Wrong date' });
    expect(cancelled.json().status).toBe('CANCELLED');
    await ctx.prisma.whatsappCampaign.update({ where: { id: c.id }, data: { scheduledAt: new Date(Date.now() - 1000) } });
    expect(await ctx.container.whatsappCampaignService.startDue()).toBe(0);
    expect((await api('POST', `/whatsapp/campaigns/${c.id}/cancel`, { confirm: true, reason: 'Again' })).statusCode).toBe(409);
  });

  it('cancelling a campaign that is sending stops what is still queued', async () => {
    const c = (await api('POST', '/whatsapp/campaigns', { name: 'All', audience: { kidStatus: 'ACTIVE' }, templateName: 'fee_due_reminder', language: 'en', params: FEE_PARAMS })).json();
    await api('POST', `/whatsapp/campaigns/${c.id}/cancel`, { confirm: true, reason: 'Sent by mistake' });
    await ctx.container.whatsappService.processQueue();
    expect(cloud.sent).toHaveLength(0);
    expect(await ctx.prisma.whatsappMessage.count({ where: { campaignId: c.id, errorCode: 'CAMPAIGN_CANCELLED' } })).toBe(2);
  });

  it('insights: who got it, who read it, who replied', async () => {
    const c = (await api('POST', '/whatsapp/campaigns', { name: 'All', audience: { kidStatus: 'ACTIVE' }, templateName: 'fee_due_reminder', language: 'en', params: FEE_PARAMS })).json();
    await ctx.container.whatsappService.processQueue();
    // Priya writes back a minute later.
    await ctx.prisma.whatsappMessage.create({ data: { direction: 'INBOUND', status: 'RECEIVED', kind: 'TEXT', phoneE164: '+919840000001', body: 'Paid today', createdAt: new Date(Date.now() + 60_000) } });
    const res = (await api('GET', `/whatsapp/campaigns/${c.id}/recipients`)).json();
    expect(res.campaign.counts).toMatchObject({ sent: 2, replied: 1 });
    expect(res.items).toEqual([
      expect.objectContaining({ parentName: 'Priya S', status: 'SENT', repliedAt: expect.any(String) }),
      expect.objectContaining({ parentName: 'Ravi K', status: 'SENT', repliedAt: null }),
    ]);
  });

  it('a marketing template skips parents who stopped our marketing messages', async () => {
    cloud.templates = [FEE_DUE, { ...PROMO, status: 'APPROVED' }];
    await api('POST', '/whatsapp/templates/sync');
    await ctx.prisma.whatsappMessage.create({ data: { direction: 'OUTBOUND', status: 'FAILED', kind: 'TEMPLATE', templateName: 'old', phoneE164: '+919840000002', errorCode: '131050' } });
    const promo = (await api('POST', '/whatsapp/campaigns', { name: 'Camp', audience: { kidStatus: 'ACTIVE' }, templateName: 'summer_camp', language: 'en', params: [{ source: 'kid_name' }] })).json();
    expect(promo).toMatchObject({ recipientCount: 1, skippedCount: 2 });
    // A utility message (fees) still reaches them.
    const fee = (await api('POST', '/whatsapp/campaigns', { name: 'Fees', audience: { kidStatus: 'ACTIVE' }, templateName: 'fee_due_reminder', language: 'en', params: FEE_PARAMS })).json();
    expect(fee).toMatchObject({ recipientCount: 2 });
  });

  it('a scheduled campaign more than an hour late is paused, not sent; resume sends it', async () => {
    const at = new Date(Date.now() + 3_600_000).toISOString();
    const c = (await api('POST', '/whatsapp/campaigns', { name: 'Holiday', audience: { kidStatus: 'ACTIVE' }, templateName: 'fee_due_reminder', language: 'en', params: FEE_PARAMS, scheduledAt: at })).json();
    await ctx.prisma.whatsappCampaign.update({ where: { id: c.id }, data: { scheduledAt: new Date(Date.now() - 2 * 3_600_000) } });
    expect(await ctx.container.whatsappCampaignService.startDue()).toBe(0);
    const paused = (await api('GET', '/whatsapp/campaigns')).json().items[0];
    expect(paused).toMatchObject({ status: 'PAUSED', pausedReason: expect.stringContaining('did not start in time') });
    expect(await ctx.prisma.whatsappMessage.count({ where: { campaignId: c.id } })).toBe(0);
    const resumed = await api('POST', `/whatsapp/campaigns/${c.id}/resume`, { confirm: true, reason: 'Still right' });
    expect(resumed.json()).toMatchObject({ status: 'SENDING', recipientCount: 2 });
    expect((await api('POST', `/whatsapp/campaigns/${c.id}/resume`, { confirm: true, reason: 'Again' })).statusCode).toBe(409);
  });

  it('send again: only to those it failed for, or who did not read', async () => {
    const c = (await api('POST', '/whatsapp/campaigns', { name: 'Fees', audience: { kidStatus: 'ACTIVE' }, templateName: 'fee_due_reminder', language: 'en', params: FEE_PARAMS })).json();
    await ctx.container.whatsappService.processQueue();
    const [priya, ravi] = cloud.sent.map((m) => m.waMessageId);
    await ctx.prisma.whatsappMessage.update({ where: { waMessageId: priya! }, data: { status: 'FAILED', errorCode: '131026' } });
    await ctx.prisma.whatsappMessage.update({ where: { waMessageId: ravi! }, data: { status: 'READ' } });

    const again = (await api('POST', `/whatsapp/campaigns/${c.id}/retarget`, { target: 'FAILED' })).json();
    expect(again).toMatchObject({ status: 'SENDING', recipientCount: 1, retargetOfId: c.id, audienceLabel: 'Failed of "Fees"', name: 'Fees (again: failed)' });
    const msg = await ctx.prisma.whatsappMessage.findFirstOrThrow({ where: { campaignId: again.id } });
    expect(msg.phoneE164).toBe('+919840000001');
    expect((await api('POST', `/whatsapp/campaigns/${c.id}/retarget`, { target: 'NOT_READ' })).json().code).toBe('RETARGET_EMPTY');
  });

  it('a parent with campaigns paused is left out; one-to-one messages are not affected', async () => {
    const priya = await ctx.prisma.parent.findUniqueOrThrow({ where: { phoneE164: '+919840000001' } });
    const res = await api('PUT', `/whatsapp/parents/${priya.id}/campaigns-paused`, { paused: true, reason: 'Asked us to stop' });
    expect(res.json()).toEqual({ parentId: priya.id, campaignsPaused: true });
    expect((await api('POST', '/whatsapp/campaigns/preview', { audience: { kidStatus: 'ACTIVE' } })).json()).toMatchObject({ recipients: 1, skippedNoConsent: 1, skippedPaused: 1 });
    const c = (await api('POST', '/whatsapp/campaigns', { name: 'All', audience: { kidStatus: 'ACTIVE' }, templateName: 'fee_due_reminder', language: 'en', params: FEE_PARAMS })).json();
    expect(c).toMatchObject({ recipientCount: 1, skippedCount: 2 });
    expect((await api('POST', '/whatsapp/test-message', { to: '+919840000001' })).json().status).toBe('SENT');
    await api('PUT', `/whatsapp/parents/${priya.id}/campaigns-paused`, { paused: false, reason: 'Wants them again' });
    expect((await api('POST', '/whatsapp/campaigns/preview', { audience: { kidStatus: 'ACTIVE' } })).json().recipients).toBe(2);
  });

  it('refuses an unapproved template, the wrong number of values, an empty group and other roles', async () => {
    const base = { name: 'Test', audience: { kidStatus: 'ACTIVE' }, language: 'en' };
    expect((await api('POST', '/whatsapp/campaigns', { ...base, templateName: 'summer_camp', params: [{ source: 'kid_name' }] })).json().code).toBe('TEMPLATE_NOT_APPROVED');
    expect((await api('POST', '/whatsapp/campaigns', { ...base, templateName: 'fee_due_reminder', params: [{ source: 'kid_name' }] })).json().code).toBe('TEMPLATE_PARAMS');
    expect((await api('POST', '/whatsapp/campaigns', { ...base, audience: { centerId: annaNagar, kidStatus: 'ACTIVE' }, templateName: 'fee_due_reminder', params: FEE_PARAMS })).json().code).toBe('AUDIENCE_EMPTY');
    const coach = await loginAs(ctx, 'SUPER_COACH');
    expect((await api('POST', '/whatsapp/campaigns', { ...base, templateName: 'fee_due_reminder', params: FEE_PARAMS }, coach)).statusCode).toBe(403);
  });
});
