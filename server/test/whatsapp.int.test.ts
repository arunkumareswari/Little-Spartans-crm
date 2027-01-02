import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryWhatsappCloudApi, WhatsappApiError, metaSignature } from '../src/integrations/whatsapp-cloud.js';
import { MemoryFileStore } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

const cloud = new MemoryWhatsappCloudApi();
const files = new MemoryFileStore();
let ctx: TestContext;
let admin: string;

const TOKEN = 'EAAG-test-access-token-0123456789';
const SECRET = 'app-secret-0123456789abcdef';
const connectBody = { phoneNumberId: '1234567890123', wabaId: '9876543210987', accessToken: TOKEN, appSecret: SECRET };

const api = (method: 'GET' | 'PUT' | 'POST', url: string, payload?: unknown, cookie = admin) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: { cookie, origin: WEB_ORIGIN }, ...(payload !== undefined ? { payload: payload as object } : {}) });

const webhook = (body: unknown, secret = SECRET) => {
  const raw = JSON.stringify(body);
  return ctx.app.inject({ method: 'POST', url: '/api/v1/webhooks/whatsapp', headers: { 'content-type': 'application/json', 'x-hub-signature-256': metaSignature(raw, secret) }, payload: raw });
};

const statusEvent = (id: string, status: string, extra: Record<string, unknown> = {}) => ({
  object: 'whatsapp_business_account',
  entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: connectBody.phoneNumberId }, statuses: [{ id, status, timestamp: '1766150000', ...extra }] } }] }],
});

beforeAll(async () => {
  ctx = await createTestContext({}, { whatsappCloud: cloud, fileStore: files });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  cloud.reset();
  admin = await loginAs(ctx, 'ADMIN');
});

describe('WhatsApp connection', () => {
  it('starts not connected with a verify token and the webhook URL; never shows secrets', async () => {
    const res = await api('GET', '/whatsapp/connection');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({ status: 'NOT_CONNECTED', hasAccessToken: false, hasAppSecret: false, webhookUrl: 'http://localhost:5173/api/v1/webhooks/whatsapp' });
    expect(body.verifyToken.length).toBeGreaterThan(20);
  });

  it('connects: secrets are stored encrypted, Meta is asked about the number, the audit holds no secret', async () => {
    const res = await api('PUT', '/whatsapp/connection', connectBody);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'CONNECTED', hasAccessToken: true, hasAppSecret: true, verifiedName: 'Little Spartans', qualityRating: 'GREEN' });
    expect(res.body).not.toContain(TOKEN);
    const row = await ctx.prisma.whatsappConnection.findUniqueOrThrow({ where: { id: 1 } });
    expect(Buffer.from(row.accessTokenEnc!).toString('utf8')).not.toContain(TOKEN);
    const audit = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'whatsapp.connect' } });
    expect(JSON.stringify(audit)).not.toContain(TOKEN);
    expect(JSON.stringify(audit)).not.toContain(SECRET);
  });

  it('a token Meta refuses leaves the number in ERROR with a plain reason', async () => {
    cloud.failNext(new WhatsappApiError('190', 'The access token has expired or was revoked. Connect WhatsApp again with a new token.', false));
    const res = await api('PUT', '/whatsapp/connection', connectBody);
    expect(res.json()).toMatchObject({ status: 'ERROR', lastError: expect.stringContaining('access token') });
  });

  it('needs a token and secret the first time; only the Admin may connect', async () => {
    expect((await api('PUT', '/whatsapp/connection', { phoneNumberId: '1234567890123', wabaId: '9876543210987' })).json().code).toBe('ACCESS_TOKEN_REQUIRED');
    const coach = await loginAs(ctx, 'SUPER_COACH');
    expect((await api('GET', '/whatsapp/connection', undefined, coach)).statusCode).toBe(403);
  });
});

describe('WhatsApp sending', () => {
  beforeEach(async () => {
    await api('PUT', '/whatsapp/connection', connectBody);
  });

  it('a message that waited more than a day is not sent', async () => {
    const old = new Date(Date.now() - 25 * 3_600_000);
    const m = await ctx.prisma.whatsappMessage.create({ data: { direction: 'OUTBOUND', status: 'QUEUED', kind: 'TEMPLATE', phoneE164: '+919840012345', templateName: 'hello_world', templateLanguage: 'en_US', createdAt: old, nextAttemptAt: old } });
    await ctx.container.whatsappService.processQueue();
    expect(await ctx.prisma.whatsappMessage.findUnique({ where: { id: m.id } })).toMatchObject({ status: 'FAILED', errorCode: 'EXPIRED' });
    expect(cloud.sent).toHaveLength(0);
  });

  it('a test of a synced template needs all its values', async () => {
    cloud.templates = [{ metaId: '1', name: 'fee_due', language: 'en', category: 'UTILITY', status: 'APPROVED', body: 'Hi {{1}}, due {{2}}.', rejectedReason: null }];
    await api('POST', '/whatsapp/templates/sync');
    const send = (params: string[]) => api('POST', '/whatsapp/test-message', { to: '9840012345', templateName: 'fee_due', language: 'en', params });
    expect((await send(['Priya'])).body).toContain('TEMPLATE_PARAMS');
    expect((await send(['Priya', ' '])).body).toContain('TEMPLATE_PARAMS');
    expect((await send(['Priya', '1 Feb'])).json()).toMatchObject({ status: 'SENT', params: ['Priya', '1 Feb'] });
  });

  it('a test message goes out at once and is logged as SENT', async () => {
    const res = await api('POST', '/whatsapp/test-message', { to: '+91 98400 12345' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'SENT', phoneE164: '+919840012345', templateName: 'hello_world', attempts: 1 });
    expect(cloud.sent).toEqual([expect.objectContaining({ kind: 'template', to: '+919840012345', name: 'hello_world' })]);
    const log = await api('GET', '/whatsapp/messages');
    expect(log.json().items).toHaveLength(1);
  });

  it('a throttled send waits and is tried again; a refused one fails at once with the reason', async () => {
    cloud.failNext(new WhatsappApiError('130429', 'Meta is limiting how fast we send. It will be retried.', true));
    const retried = (await api('POST', '/whatsapp/test-message', { to: '9840012345' })).json();
    expect(retried).toMatchObject({ status: 'QUEUED', errorCode: '130429', attempts: 1 });

    cloud.failNext(new WhatsappApiError('132001', 'The template does not exist in this language, or is not approved yet.', false));
    const failed = (await api('POST', '/whatsapp/test-message', { to: '9840012346', templateName: 'no_such' })).json();
    expect(failed).toMatchObject({ status: 'FAILED', errorCode: '132001' });
  });

  it('a bad number is refused before anything is queued', async () => {
    const res = await api('POST', '/whatsapp/test-message', { to: '12345678' });
    expect(res.json().code).toBe('PHONE_INVALID');
    expect(await ctx.prisma.whatsappMessage.count()).toBe(0);
  });

  it('two senders never send the same message twice', async () => {
    await ctx.prisma.whatsappMessage.createMany({
      data: Array.from({ length: 6 }, (_, i) => ({ direction: 'OUTBOUND' as const, status: 'QUEUED' as const, kind: 'TEMPLATE' as const, templateName: 'hello_world', templateLanguage: 'en_US', phoneE164: `+91984001234${i}`, nextAttemptAt: new Date(Date.now() - 60_000) })),
    });
    const [a, b] = await Promise.all([ctx.container.whatsappService.processQueue(4), ctx.container.whatsappService.processQueue(4)]);
    expect(a + b).toBe(6);
    expect(new Set(cloud.sent.map((m) => m.to)).size).toBe(6);
    expect(cloud.sent).toHaveLength(6);
  });
});

describe('WhatsApp webhook', () => {
  beforeEach(async () => {
    await api('PUT', '/whatsapp/connection', connectBody);
  });

  it('answers Meta’s verify handshake only with the right token', async () => {
    const token = (await api('GET', '/whatsapp/connection')).json().verifyToken;
    const ok = await ctx.app.inject({ method: 'GET', url: `/api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=12345` });
    expect(ok.statusCode).toBe(200);
    expect(ok.body).toBe('12345');
    const bad = await ctx.app.inject({ method: 'GET', url: '/api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345' });
    expect(bad.statusCode).toBe(401);
  });

  it('refuses a body not signed with our app secret', async () => {
    const res = await webhook(statusEvent('wamid.x', 'delivered'), 'someone-else-secret-000');
    expect(res.statusCode).toBe(401);
  });

  it('delivery receipts move the message forward only', async () => {
    await api('POST', '/whatsapp/test-message', { to: '9840012345' });
    const wamid = cloud.sent[0]!.waMessageId;
    expect((await webhook(statusEvent(wamid, 'read'))).statusCode).toBe(200);
    await webhook(statusEvent(wamid, 'delivered')); // late, out of order: ignored
    const m = await ctx.prisma.whatsappMessage.findUniqueOrThrow({ where: { waMessageId: wamid } });
    expect(m.status).toBe('READ');
    expect(m.readAt).not.toBeNull();
  });

  it('a failed receipt records Meta’s reason', async () => {
    await api('POST', '/whatsapp/test-message', { to: '9840012345' });
    const wamid = cloud.sent[0]!.waMessageId;
    await webhook(statusEvent(wamid, 'failed', { errors: [{ code: 131026, title: 'Message undeliverable' }] }));
    const m = await ctx.prisma.whatsappMessage.findUniqueOrThrow({ where: { waMessageId: wamid } });
    expect(m).toMatchObject({ status: 'FAILED', errorCode: '131026', errorText: 'Message undeliverable' });
  });

  it('stores a parent’s message once, even when Meta sends it twice', async () => {
    const event = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: connectBody.phoneNumberId }, messages: [{ id: 'wamid.in.1', from: '919840012345', timestamp: '1766150000', type: 'text', text: { body: 'Can we move to Saturday?' } }] } }] }],
    };
    await webhook(event);
    await webhook(event);
    const inbound = await api('GET', '/whatsapp/messages?direction=INBOUND');
    expect(inbound.json().items).toEqual([expect.objectContaining({ phoneE164: '+919840012345', body: 'Can we move to Saturday?', status: 'RECEIVED' })]);
  });

  it('ignores traffic for another number on the same Meta app', async () => {
    const event = { object: 'whatsapp_business_account', entry: [{ changes: [{ value: { metadata: { phone_number_id: '5555555555' }, messages: [{ id: 'wamid.other', from: '919840099999', type: 'text', text: { body: 'hi' } }] } }] }] };
    await webhook(event);
    expect(await ctx.prisma.whatsappMessage.count({ where: { direction: 'INBOUND' } })).toBe(0);
  });
});

describe('WhatsApp Inbox', () => {
  const inbound = (id: string, from: string, body: string, at: Date, name?: string) => ({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: connectBody.phoneNumberId }, ...(name ? { contacts: [{ wa_id: from, profile: { name } }] } : {}), messages: [{ id, from, timestamp: String(Math.floor(at.getTime() / 1000)), type: 'text', text: { body } }] } }] }],
  });
  const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000);
  beforeEach(async () => {
    await api('PUT', '/whatsapp/connection', connectBody);
  });

  it('counts their new messages until the chat is opened', async () => {
    await webhook(inbound('u1', '919840033333', 'Hi', ago(2)));
    await webhook(inbound('u2', '919840033333', 'Are you there?', ago(1)));
    const [chat] = (await api('GET', '/whatsapp/chats')).json().items;
    expect(chat.unread).toBe(2);
    expect((await api('POST', `/whatsapp/chats/${chat.id}/read`)).json().unread).toBe(0);
    await webhook(inbound('u3', '919840033333', 'Hello', new Date(Date.now() + 2000)));
    expect((await api('GET', '/whatsapp/chats')).json().items[0].unread).toBe(1);
  });

  it('lists every number we wrote to or heard from, latest first, with the enquiry’s name when there is one', async () => {
    await api('POST', '/whatsapp/test-message', { to: '9840000000' }); // we wrote, they never did: still listed
    await ctx.prisma.lead.create({ data: { code: 'LEAD-T1', parentName: 'Meena', phoneE164: '+919840011111', childName: 'Tara', source: 'WALK_IN', lastResponseAt: new Date() } });
    await webhook(inbound('w1', '919840011111', 'Hello', ago(3)));
    await webhook(inbound('w2', '919840022222', 'Any seats?', ago(1)));
    await webhook(inbound('w3', '919840011111', 'Is Saturday ok?', ago(2)));
    const { items } = (await api('GET', '/whatsapp/chats')).json();
    expect(items.map((c: { phoneE164: string; leadName: string | null; kidNames: string[]; lastBody: string }) => [c.phoneE164, c.leadName, c.kidNames, c.lastBody])).toEqual([
      ['+919840000000', null, [], null],
      ['+919840022222', null, [], 'Any seats?'],
      ['+919840011111', 'Meena', ['Tara'], 'Is Saturday ok?'],
    ]);
  });

  it('the Admin can name a number we do not know, and clear it; a known one is changed in Kids or Enquiries', async () => {
    await webhook(inbound('wamid.N1', '4917675535083', 'Hi', ago(1), 'Gayathri'));
    const [chat] = (await api('GET', '/whatsapp/chats')).json().items;
    expect(chat).toMatchObject({ profileName: 'Gayathri', contactName: null });
    const rename = (name: string, cookie = admin) => api('PUT', `/whatsapp/chats/${chat.id}/name`, { name }, cookie);
    const named = await rename(' Gayathri - Avira amma ');
    expect(named.statusCode, named.body).toBe(200);
    expect((await api('GET', '/whatsapp/chats')).json().items[0].contactName).toBe('Gayathri - Avira amma');
    expect((await rename('')).json().contactName).toBeNull();
    expect((await rename('x'.repeat(81))).statusCode).toBe(400);
    expect((await rename('X', await loginAs(ctx, 'COACH'))).statusCode).toBe(403);
    await ctx.prisma.lead.create({ data: { code: 'LEAD-N1', parentName: 'Gayathri R', phoneE164: chat.phoneE164, childName: 'Avira', source: 'WALK_IN', lastResponseAt: new Date() } });
    expect((await rename('Other')).json().code).toBe('CONTACT_KNOWN');
    expect(await ctx.prisma.auditLog.count({ where: { action: 'whatsapp.contact_name' } })).toBe(2);
  });

  it('shows one conversation in order, a template with its real text, and sends a reply', async () => {
    cloud.templates = [{ metaId: '1', name: 'fee_due', language: 'en', category: 'UTILITY', status: 'APPROVED', body: 'Hi {{1}}, due {{2}}.', rejectedReason: null }];
    await api('POST', '/whatsapp/templates/sync');
    await webhook(inbound('w1', '919840011111', 'Hello', ago(1)));
    await webhook(inbound('w2', '919840022222', 'Someone else', ago(1)));
    await api('POST', '/whatsapp/test-message', { to: '9840011111', templateName: 'fee_due', language: 'en', params: ['Priya', '1 Feb'] });
    const id = (await api('GET', '/whatsapp/chats')).json().items.find((c: { phoneE164: string }) => c.phoneE164 === '+919840011111').id;
    const reply = await api('POST', `/whatsapp/chats/${id}/reply`, { body: ' See you Saturday ' });
    expect(reply.json()).toMatchObject({ status: 'SENT', kind: 'TEXT', body: 'See you Saturday', phoneE164: '+919840011111' });
    expect(cloud.sent.at(-1)).toMatchObject({ kind: 'text', to: '+919840011111' });
    const { chat, messages } = (await api('GET', `/whatsapp/chats/${id}`)).json();
    expect(chat).toMatchObject({ id, lastDirection: 'OUTBOUND', lastBody: 'See you Saturday' });
    expect(messages.map((m: { body: string }) => m.body)).toEqual(['Hello', 'Hi Priya, due 1 Feb.', 'See you Saturday']);
    const audit = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'whatsapp.reply' } });
    expect(JSON.stringify(audit)).not.toContain('Saturday');
  });

  it('keeps the person’s own WhatsApp name, the latest one, and the lines and ticks of a reply', async () => {
    await webhook(inbound('w1', '919840022222', 'Hi', ago(3), 'Old name'));
    await webhook(inbound('w2', '919840022222', 'Hi again', ago(2), ' Kavi\n Raj '));
    await webhook(inbound('w3', '919840022222', 'No name this time', ago(1)));
    const [chat] = (await api('GET', '/whatsapp/chats')).json().items;
    expect(chat).toMatchObject({ profileName: 'Kavi Raj', parentName: null, leadName: null, lastStatus: 'RECEIVED' });
    const reply = (await api('POST', `/whatsapp/chats/${chat.id}/reply`, { body: 'Line one\n\nLine two' })).json();
    expect(reply.body).toBe('Line one\n\nLine two');
    expect(cloud.sent.at(-1)).toMatchObject({ body: 'Line one\n\nLine two' });
    await webhook(statusEvent(cloud.sent.at(-1)!.waMessageId, 'read'));
    expect((await api('GET', '/whatsapp/chats')).json().items[0]).toMatchObject({ lastStatus: 'READ', lastDirection: 'OUTBOUND' });
  });

  it('sends a PDF with a caption through the queue, and gives the file back', async () => {
    await webhook(inbound('w1', '919840011111', 'Fee list please', ago(1)));
    const { id } = (await api('GET', '/whatsapp/chats')).json().items[0];
    const pdf = Buffer.from('%PDF-1.4 fees');
    const queued = (await api('POST', `/whatsapp/chats/${id}/media`, { name: '../x/Fee "list".exe', data: `data:image/png;base64,${pdf.toString('base64')}`, caption: 'Here it is' })).json();
    expect(queued).toMatchObject({ status: 'QUEUED', body: 'Here it is', mediaType: 'application/pdf', mediaName: 'Fee list.pdf' });
    await ctx.container.whatsappService.processQueue();
    expect(cloud.sent.at(-1)).toMatchObject({ kind: 'media', to: '+919840011111', media: { kind: 'document', caption: 'Here it is', fileName: 'Fee list.pdf', data: pdf } });
    const chat = (await api('GET', `/whatsapp/chats/${id}`)).json();
    expect(chat.messages.at(-1)).toMatchObject({ status: 'SENT', mediaType: 'application/pdf' });
    expect(chat.chat).toMatchObject({ lastMediaType: 'application/pdf' });
    const file = await api('GET', `/whatsapp/messages/${queued.id}/media`);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(file.rawPayload.equals(pdf)).toBe(true);
    const coach = await loginAs(ctx, 'SUPER_COACH');
    expect((await api('GET', `/whatsapp/messages/${queued.id}/media`, undefined, coach)).statusCode).toBe(403);
  });

  it('refuses a file that is not a photo, MP4 or PDF, whatever its name says, and any file after 24 hours', async () => {
    await webhook(inbound('w1', '919840011111', 'Hi', ago(1)));
    await webhook(inbound('w2', '919840022222', 'Hi', ago(30)));
    const chats = (await api('GET', '/whatsapp/chats')).json().items as Array<{ id: string }>;
    const send = (id: string, content: string) => api('POST', `/whatsapp/chats/${id}/media`, { name: 'a.pdf', data: `data:application/pdf;base64,${Buffer.from(content).toString('base64')}` });
    expect((await send(chats[0]!.id, '<html><script>alert(1)</script>')).json().code).toBe('MEDIA_TYPE');
    expect((await send(chats[1]!.id, '%PDF-1.4 a longer file')).json().code).toBe('REPLY_WINDOW_CLOSED');
    expect(await ctx.prisma.whatsappMessage.count({ where: { direction: 'OUTBOUND' } })).toBe(0);
  });

  it('sends an approved template even after 24 hours, but an offer only to someone who agreed to offers', async () => {
    cloud.templates = [
      { metaId: '1', name: 'demo_day', language: 'en', category: 'UTILITY', status: 'APPROVED', body: 'Hi {{1}}, see you.', rejectedReason: null },
      { metaId: '2', name: 'offer', language: 'en', category: 'MARKETING', status: 'APPROVED', body: 'Big offer', rejectedReason: null },
    ];
    await api('POST', '/whatsapp/templates/sync');
    const lead = await ctx.prisma.lead.create({ data: { code: 'LEAD-T2', parentName: 'Meena', phoneE164: '+919840011111', childName: 'Tara', source: 'WALK_IN', lastResponseAt: new Date() } });
    await webhook(inbound('w1', '919840011111', 'Hi', ago(30)));
    const { id } = (await api('GET', '/whatsapp/chats')).json().items[0];
    const send = (templateName: string, params: string[] = []) => api('POST', `/whatsapp/chats/${id}/template`, { templateName, language: 'en', params });
    expect((await send('demo_day', ['Meena'])).json()).toMatchObject({ status: 'SENT', phoneE164: '+919840011111' });
    expect((await send('demo_day')).json().code).toBe('TEMPLATE_PARAMS');
    expect((await send('not_ours')).json().code).toBe('TEMPLATE_UNKNOWN');
    expect((await send('offer')).json().code).toBe('NO_CONSENT');
    await ctx.prisma.lead.update({ where: { id: lead.id }, data: { whatsappMarketingConsentAt: new Date() } });
    expect((await send('offer')).json()).toMatchObject({ status: 'SENT' });
  });

  it('refuses a reply after 24 hours, an unknown chat, and anyone but the Admin', async () => {
    await webhook(inbound('w1', '919840011111', 'Hello', ago(25)));
    const { id } = (await api('GET', '/whatsapp/chats')).json().items[0];
    expect((await api('POST', `/whatsapp/chats/${id}/reply`, { body: 'Hi' })).json().code).toBe('REPLY_WINDOW_CLOSED');
    expect(cloud.sent).toHaveLength(0);
    expect((await api('GET', '/whatsapp/chats/0192f0c0-0000-7000-8000-000000000000')).statusCode).toBe(404);
    const coach = await loginAs(ctx, 'SUPER_COACH');
    expect((await api('GET', '/whatsapp/chats', undefined, coach)).statusCode).toBe(403);
    expect((await api('POST', `/whatsapp/chats/${id}/reply`, { body: 'Hi' }, coach)).statusCode).toBe(403);
  });
});

describe('the Inbox also lists numbers we only sent to', () => {
  it('shows an outgoing message with the reply box closed', async () => {
    await ctx.prisma.whatsappMessage.create({ data: { direction: 'OUTBOUND', phoneE164: '+919840077777', kind: 'TEMPLATE', templateName: 'demo_confirmation', templateLanguage: 'en', status: 'DELIVERED' } });
    const res = await ctx.app.inject({ method: 'GET', url: '/api/v1/whatsapp/chats', headers: { cookie: await loginAs(ctx, 'ADMIN'), origin: WEB_ORIGIN } });
    expect(res.statusCode, res.body).toBe(200);
    const chat = res.json().items.find((c: { phoneE164: string }) => c.phoneE164 === '+919840077777');
    expect(chat).toMatchObject({ lastInboundAt: null, lastDirection: 'OUTBOUND', lastTemplateName: 'demo_confirmation' });
    expect(new Date(chat.replyUntil).getTime()).toBe(0);
  });
});
