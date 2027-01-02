import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryWhatsappCloudApi, unsupportedReason } from '../src/integrations/whatsapp-cloud.js';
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

const FEE_DUE = { metaId: '11', name: 'fee_due_reminder', language: 'en', category: 'UTILITY', status: 'APPROVED', body: "Hi {{1}}, {{2}}'s {{3}} fee is due on {{4}}.", rejectedReason: null };
const PROMO = { metaId: '12', name: 'summer_camp', language: 'en', category: 'MARKETING', status: 'PENDING', body: 'Camp for {{1}}!', rejectedReason: null };
const FEE_PARAMS = [{ source: 'parent_name' }, { source: 'kid_name' }, { source: 'program' }, { source: 'due_date' }];

const month = () => todayIst(new Date()).slice(0, 7);
/** The day the kids below started: what a kid who never paid is due from. */
const firstOfMonth = () => `1 ${new Date(`${month()}-01T00:00:00Z`).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })}`;

async function family(name: string, phone: string, optIn: boolean, kids: Array<{ name: string; batchId: string }>, marketing = optIn) {
  const user = await ctx.prisma.user.create({ data: { email: `${name.toLowerCase().replace(/\W/g, '')}@test.local`, fullName: name, passwordHash: 'x', status: 'ACTIVE' } });
  const parent = await ctx.prisma.parent.create({ data: { userId: user.id, fullName: name, phoneE164: phone, relationship: 'MOTHER', whatsappOptIn: optIn, whatsappMarketingOptIn: marketing } });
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

describe('WhatsApp template values and unsupported templates', () => {
  const map = (params: object[]) => api('PUT', '/whatsapp/templates/mapping', { name: 'fee_due_reminder', language: FEE_DUE.language, params });
  const fee = async () => (await api('GET', '/whatsapp/templates')).json().items.find((t: { name: string }) => t.name === 'fee_due_reminder');

  it('saves the values, keeps them over a sync, and forgets them when Meta’s text changes', async () => {
    const res = await map(FEE_PARAMS);
    expect(res.statusCode).toBe(200);
    await api('POST', '/whatsapp/templates/sync');
    expect((await fee()).params).toEqual(FEE_PARAMS);
    cloud.templates = [{ ...FEE_DUE, body: 'Hi {{1}}, a new text.' }];
    await api('POST', '/whatsapp/templates/sync');
    expect((await fee()).params).toEqual([]);
  });

  it('refuses the wrong number of values and a value that is off', async () => {
    expect((await map([{ source: 'parent_name' }])).statusCode).toBe(422);
    expect((await map([...FEE_PARAMS.slice(1), { source: 'due_amount' }])).statusCode).toBe(422);
  });

  it('a template we cannot send is refused everywhere', async () => {
    cloud.templates = [{ ...FEE_DUE, unsupportedReason: 'Its header needs a picture.' }];
    await api('POST', '/whatsapp/templates/sync');
    expect((await fee()).unsupportedReason).toBe('Its header needs a picture.');
    const saved = await map(FEE_PARAMS);
    const sent = await api('POST', '/whatsapp/campaigns', { name: 'Fees', audience: { kidStatus: 'ACTIVE' }, templateName: 'fee_due_reminder', language: FEE_DUE.language, params: FEE_PARAMS });
    const auto = await api('PUT', '/whatsapp/automations/FEE_DUE_REMINDER', { enabled: true, templateName: 'fee_due_reminder', language: FEE_DUE.language, params: FEE_PARAMS });
    for (const res of [saved, sent, auto]) expect(res.body).toContain('TEMPLATE_UNSUPPORTED');
  });
});

describe('WhatsApp per-kid campaigns and offers', () => {
  const OFFER_TEMPLATE = { metaId: '13', name: 'offer_news', language: 'en', category: 'MARKETING', status: 'APPROVED', body: 'Hi {{1}}, {{2}}: {{3}} off till {{4}}.', rejectedReason: null };
  const offerParams = [{ source: 'parent_name' }, { source: 'kid_name' }, { source: 'offer_discount' }, { source: 'offer_ends' }];
  const messages = () => ctx.prisma.whatsappMessage.findMany({ where: { campaignId: { not: null } }, orderBy: [{ phoneE164: 'asc' }, { createdAt: 'asc' }] });

  it('one message per kid, each with its own kid; sending again repeats only the failed kid', async () => {
    const res = await api('POST', '/whatsapp/campaigns', { name: 'Per kid', audience: { kidStatus: 'ACTIVE', perKid: true }, templateName: 'fee_due_reminder', language: FEE_DUE.language, params: [{ source: 'parent_name' }, { source: 'kid_name' }, { source: 'program' }, { source: 'location' }] });
    expect(res.statusCode, res.body).toBe(200);
    const first = await messages();
    expect(first.map((m) => (m.params as string[])[1]).sort()).toEqual(['Arjun', 'Kavin', 'Meera']);
    const meera = first.find((m) => (m.params as string[])[1] === 'Meera')!;
    await ctx.prisma.whatsappMessage.update({ where: { id: meera.id }, data: { status: 'FAILED', errorCode: '131000' } });
    const again = await api('POST', `/whatsapp/campaigns/${res.json().id}/retarget`, { target: 'FAILED' });
    expect(again.statusCode, again.body).toBeLessThan(300);
    const second = (await messages()).filter((m) => m.campaignId === again.json().id);
    expect(second.map((m) => (m.params as string[])[1])).toEqual(['Meera']);
  });

  it('an offer goes with a marketing template only, to parents who agreed to offers', async () => {
    cloud.templates = [FEE_DUE, OFFER_TEMPLATE];
    await api('POST', '/whatsapp/templates/sync');
    // Ravi agreed to updates only.
    await ctx.prisma.parent.updateMany({ where: { phoneE164: '+919840000002' }, data: { whatsappMarketingOptIn: false } });
    const offer = await ctx.prisma.offer.create({ data: { name: 'Pongal', discountType: 'PERCENT', discountValue: 10, startsOn: new Date('2026-01-01'), endsOn: new Date('2099-01-20'), allPlans: true } });
    const send = (templateName: string, offerId?: string) =>
      api('POST', '/whatsapp/campaigns', { name: 'Offer', audience: { kidStatus: 'ACTIVE', ...(offerId ? { offerId } : {}) }, templateName, language: 'en', params: offerParams });
    expect((await send('fee_due_reminder', offer.id)).body).toContain('OFFER_NEEDS_MARKETING');
    expect((await send('offer_news')).body).toContain('OFFER_NOT_AVAILABLE');
    const ok = await send('offer_news', offer.id);
    expect(ok.statusCode, ok.body).toBe(200);
    const sent = await messages();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.params).toEqual(['Priya S', 'Arjun and Meera', '10%', '20 Jan']);
  });
});

describe('WhatsApp campaigns', () => {
  it('previews who gets it: one message per parent, parents without consent left out', async () => {
    const all = (await api('POST', '/whatsapp/campaigns/preview', { audience: { kidStatus: 'ACTIVE' } })).json();
    expect(all).toMatchObject({ recipients: 2, skippedNoConsent: 1 });
    const anna = (await api('POST', '/whatsapp/campaigns/preview', { audience: { centerId: annaNagar, kidStatus: 'ACTIVE' } })).json();
    expect(anna).toMatchObject({ recipients: 0, skippedNoConsent: 1 });
    const notPaid = (await api('POST', '/whatsapp/campaigns/preview', { audience: { kidStatus: 'ACTIVE', fee: 'not_paid' }, params: FEE_PARAMS })).json();
    expect(notPaid).toMatchObject({ recipients: 1, sample: { parentName: 'Priya S', values: ['Priya S', 'Arjun and Meera', 'Football', firstOfMonth()] } });
  });

  it('send now: queues one message per parent with their own values, and the sender sends it', async () => {
    const res = await api('POST', '/whatsapp/campaigns', { name: 'Fee due', audience: { centerId: kkNagar, kidStatus: 'ACTIVE', fee: 'not_paid' }, templateName: 'fee_due_reminder', language: 'en', params: FEE_PARAMS });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'SENDING', recipientCount: 1, skippedCount: 0, audienceLabel: 'KK Nagar · Active kids · Fee not paid this month', counts: { queued: 1 } });
    await ctx.container.whatsappService.processQueue();
    expect(cloud.sent).toEqual([expect.objectContaining({ to: '+919840000001', name: 'fee_due_reminder', bodyParams: ['Priya S', 'Arjun and Meera', 'Football', firstOfMonth()] })]);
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

  it('a marketing template needs marketing consent; a service message needs the other one', async () => {
    cloud.templates = [FEE_DUE, { ...PROMO, status: 'APPROVED' }];
    await api('POST', '/whatsapp/templates/sync');
    await ctx.prisma.parent.update({ where: { phoneE164: '+919840000001' }, data: { whatsappMarketingOptIn: false } });
    await ctx.prisma.parent.update({ where: { phoneE164: '+919840000002' }, data: { whatsappOptIn: false } });
    const audience = { kidStatus: 'ACTIVE' };
    const preview = async (templateName: string) => (await api('POST', '/whatsapp/campaigns/preview', { audience, params: [{ source: 'parent_name' }], templateName, language: 'en' })).json();
    expect(await preview('summer_camp')).toMatchObject({ recipients: 1, skippedNoConsent: 2, sample: { parentName: 'Ravi K' } });
    expect(await preview('fee_due_reminder')).toMatchObject({ recipients: 1, skippedNoConsent: 2, sample: { parentName: 'Priya S' } });
    await api('POST', '/whatsapp/campaigns', { name: 'Camp', audience, templateName: 'summer_camp', language: 'en', params: [{ source: 'parent_name' }] });
    await ctx.container.whatsappService.processQueue();
    expect(cloud.sent.map((m) => m.to)).toEqual(['+919840000002']);
  });

  it('consent is checked again just before sending: taken back after queueing means not sent', async () => {
    const c = (await api('POST', '/whatsapp/campaigns', { name: 'Fees', audience: { kidStatus: 'ACTIVE' }, templateName: 'fee_due_reminder', language: 'en', params: FEE_PARAMS })).json();
    expect(c.counts.queued).toBe(2);
    await ctx.prisma.parent.update({ where: { phoneE164: '+919840000001' }, data: { whatsappOptIn: false } });
    await ctx.prisma.parent.update({ where: { phoneE164: '+919840000002' }, data: { whatsappCampaignsPausedAt: new Date() } });
    await ctx.container.whatsappService.processQueue();
    expect(cloud.sent).toHaveLength(0);
    const rows = await ctx.prisma.whatsappMessage.findMany({ where: { campaignId: c.id }, orderBy: { phoneE164: 'asc' } });
    expect(rows.map((r) => [r.status, r.errorCode])).toEqual([['FAILED', 'NO_CONSENT'], ['FAILED', 'CAMPAIGNS_PAUSED']]);
  });

  it('a parent we have no due date for is not messaged: shown in the preview and as failed with the reason', async () => {
    // Ravi is paid up for the next year, so there is no fee coming up to remind about.
    await ctx.prisma.payment.updateMany({ data: { periodTo: new Date('2029-12-01') } });
    const audience = { kidStatus: 'ACTIVE' };
    const template = { templateName: 'fee_due_reminder', language: 'en', params: FEE_PARAMS };
    const preview = (await api('POST', '/whatsapp/campaigns/preview', { audience, ...template })).json();
    expect(preview).toMatchObject({ recipients: 1, skippedMissing: 1, missing: ['Due date'], sample: { parentName: 'Priya S' } });
    const c = (await api('POST', '/whatsapp/campaigns', { name: 'Fees', audience, ...template })).json();
    expect(c).toMatchObject({ recipientCount: 2, counts: { queued: 1, failed: 1 } });
    await ctx.container.whatsappService.processQueue();
    expect(cloud.sent.map((m) => m.to)).toEqual(['+919840000001']);
    const { items } = (await api('GET', `/whatsapp/campaigns/${c.id}/recipients`)).json();
    expect(items.find((i: { phoneE164: string }) => i.phoneE164 === '+919840000002')).toMatchObject({ status: 'FAILED', errorText: 'Not sent: no due date for this parent.' });
  });

  it('due amount cannot be used, and a campaign saved with it earlier sends nothing', async () => {
    const params = [{ source: 'parent_name' }, { source: 'kid_name' }, { source: 'due_amount' }, { source: 'due_date' }];
    const audience = { kidStatus: 'ACTIVE' };
    for (const res of [
      await api('POST', '/whatsapp/campaigns/preview', { audience, params }),
      await api('POST', '/whatsapp/campaigns', { name: 'Fees', audience, templateName: 'fee_due_reminder', language: 'en', params }),
    ]) expect(res.json()).toMatchObject({ code: 'TEMPLATE_PARAMS', detail: expect.stringContaining('due amount cannot be sent yet') });

    const at = new Date(Date.now() + 3_600_000);
    const c = (await api('POST', '/whatsapp/campaigns', { name: 'Old', audience, templateName: 'fee_due_reminder', language: 'en', params: FEE_PARAMS, scheduledAt: at.toISOString() })).json();
    await ctx.prisma.whatsappCampaign.update({ where: { id: c.id }, data: { params, scheduledAt: new Date() } });
    expect(await ctx.container.whatsappCampaignService.startDue()).toBe(1);
    await ctx.container.whatsappService.processQueue();
    expect(cloud.sent).toHaveLength(0);
  });

  it('a queued message with a blank value is stopped before it reaches Meta', async () => {
    await api('POST', '/whatsapp/campaigns', { name: 'Fees', audience: { kidStatus: 'ACTIVE', fee: 'not_paid' }, templateName: 'fee_due_reminder', language: 'en', params: FEE_PARAMS });
    await ctx.prisma.whatsappMessage.updateMany({ data: { params: ['Priya S', '-', 'Football', '1 Jan'] } });
    await ctx.container.whatsappService.processQueue();
    expect(cloud.sent).toHaveLength(0);
    expect(await ctx.prisma.whatsappMessage.findFirstOrThrow()).toMatchObject({ status: 'FAILED', errorCode: 'MISSING_DATA' });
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
    const idOf = (to: string) => cloud.sent.find((m) => m.to === to)?.waMessageId; // the queue has no fixed order
    const [priya, ravi] = [idOf('+919840000001'), idOf('+919840000002')];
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

describe('campaigns with a photo, video or PDF', () => {
  const POSTER = { metaId: '21', name: 'camp_poster', language: 'en', category: 'UTILITY', status: 'APPROVED', body: 'Hi {{1}}, our camp.', rejectedReason: null };
  const dataUrl = (bytes: number[], type: string) => `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
  const photo = { name: 'poster.png', data: dataUrl([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4], 'image/png') };
  const pdf = { name: 'a.pdf', data: dataUrl([...Buffer.from('%PDF-1.4 test file body')], 'application/pdf') };
  const base = { name: 'Camp', audience: { kidStatus: 'ACTIVE' }, templateName: 'camp_poster', language: 'en', params: [{ source: 'parent_name' }] };

  beforeEach(async () => {
    const reason = unsupportedReason('UTILITY', [{ type: 'HEADER', format: 'IMAGE' }, { type: 'BODY', text: POSTER.body }]);
    cloud.templates = [{ ...POSTER, unsupportedReason: reason }];
    await api('POST', '/whatsapp/templates/sync');
  });

  it('says which file the template needs, and refuses none or the wrong kind', async () => {
    expect((await api('GET', '/whatsapp/templates')).json().items[0]).toMatchObject({ header: 'image', needsDocument: false });
    expect((await api('POST', '/whatsapp/campaigns', base)).json().code).toBe('CAMPAIGN_FILE_NEEDED');
    expect((await api('POST', '/whatsapp/campaigns', { ...base, file: pdf })).json().code).toBe('MEDIA_TYPE');
    expect(cloud.sent).toHaveLength(0);
  });

  it('uploads the file once and puts it on every parent’s message', async () => {
    const res = await api('POST', '/whatsapp/campaigns', { ...base, file: photo });
    expect(res.statusCode, res.body).toBe(200);
    await ctx.container.whatsappService.processQueue();
    expect(cloud.uploads).toEqual(['poster.png']);
    expect(cloud.sent.map((s) => s.header)).toEqual([
      { kind: 'image', mediaId: 'media.1', fileName: 'poster.png' },
      { kind: 'image', mediaId: 'media.1', fileName: 'poster.png' },
    ]);
    const saved = await ctx.prisma.whatsappMessage.findFirstOrThrow({ where: { campaignId: res.json().id } });
    expect(saved).toMatchObject({ mediaType: 'image/png', mediaName: 'poster.png' });
  });

  it('a file saved on the template goes with the campaign, and survives a sync', async () => {
    const saved = await api('PUT', '/whatsapp/templates/mapping', { name: 'camp_poster', language: 'en', params: [{ source: 'parent_name' }], file: photo });
    expect(saved.statusCode, saved.body).toBe(200);
    await api('POST', '/whatsapp/templates/sync');
    expect((await api('GET', '/whatsapp/templates')).json().items[0]).toMatchObject({ fileName: 'poster.png' });
    const file = await api('GET', '/whatsapp/templates/file?name=camp_poster&language=en');
    expect(file.headers['content-type']).toBe('image/png');
    expect((await api('POST', '/whatsapp/campaigns', base)).statusCode).toBe(200);
    await ctx.container.whatsappService.processQueue();
    expect(cloud.sent[0]!.header).toMatchObject({ kind: 'image', fileName: 'poster.png' });
  });

  it('takes no file, and no campaign, for a template that an automation which is on is using', async () => {
    const receipt = { ...POSTER, name: 'receipt_pdf', unsupportedReason: unsupportedReason('UTILITY', [{ type: 'HEADER', format: 'DOCUMENT' }]) };
    cloud.templates = [receipt];
    await api('POST', '/whatsapp/templates/sync');
    await ctx.prisma.whatsappAutomation.update({ where: { key: 'PAYMENT_RECEIPT' }, data: { enabled: true, enabledAt: new Date(), templateName: 'receipt_pdf', templateLanguage: 'en' } });
    expect((await api('GET', '/whatsapp/templates')).json().items[0]).toMatchObject({ automations: ['PAYMENT_RECEIPT'], fileLocked: true });
    const saved = await api('PUT', '/whatsapp/templates/mapping', { name: 'receipt_pdf', language: 'en', params: [{ source: 'parent_name' }], file: pdf });
    expect(saved.json().code).toBe('TEMPLATE_IN_AUTOMATION');
    expect((await api('POST', '/whatsapp/campaigns', { ...base, templateName: 'receipt_pdf', file: pdf })).json().code).toBe('TEMPLATE_IN_AUTOMATION');
  });
});
