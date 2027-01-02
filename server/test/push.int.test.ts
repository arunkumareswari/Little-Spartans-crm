import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryWhatsappCloudApi, metaSignature } from '../src/integrations/whatsapp-cloud.js';
import { MemoryFileStore } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

const sent: { endpoint: string; payload: { title: string; body: string } }[] = [];
let gone = false;
let ctx: TestContext;
let admin: string;

const SECRET = 'app-secret-0123456789abcdef';
const device = { endpoint: 'https://fcm.googleapis.com/fcm/send/device-1', keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } };
const api = (method: 'GET' | 'PUT' | 'POST', url: string, payload?: unknown, cookie = admin) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: { cookie, origin: WEB_ORIGIN }, ...(payload !== undefined ? { payload: payload as object } : {}) });

async function receive(id: string, text: string) {
  const raw = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '1234567890123' }, messages: [{ id, from: '919840033333', type: 'text', text: { body: text }, timestamp: String(Math.floor(Date.now() / 1000)) }] } }] }],
  });
  await ctx.app.inject({ method: 'POST', url: '/api/v1/webhooks/whatsapp', headers: { 'content-type': 'application/json', 'x-hub-signature-256': metaSignature(raw, SECRET) }, payload: raw });
  // The notification is sent after Meta has been answered.
  await new Promise((r) => setTimeout(r, 400));
}

beforeAll(async () => {
  ctx = await createTestContext({}, {
    whatsappCloud: new MemoryWhatsappCloudApi(),
    fileStore: new MemoryFileStore(),
    sendPush: async (t, payload) => {
      if (gone) throw Object.assign(new Error('gone'), { statusCode: 410 });
      sent.push({ endpoint: t.endpoint, payload: JSON.parse(payload) });
    },
  });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  sent.length = 0;
  gone = false;
  admin = await loginAs(ctx, 'ADMIN');
  await api('PUT', '/whatsapp/connection', { phoneNumberId: '1234567890123', wabaId: '9876543210987', accessToken: 'EAAG-test-access-token-0123456789', appSecret: SECRET });
});

describe('Notifications', () => {
  it('tells a signed-in Admin device about a new message, once', async () => {
    const key = (await api('GET', '/push/key')).json().publicKey;
    expect(key.length).toBeGreaterThan(60);
    expect((await api('GET', '/push/key')).json().publicKey).toBe(key);
    expect((await api('POST', '/push/subscribe', device)).statusCode).toBe(200);
    await receive('p1', 'Is Saturday ok?');
    await receive('p1', 'Is Saturday ok?'); // Meta repeats a webhook
    expect(sent).toEqual([{ endpoint: device.endpoint, payload: expect.objectContaining({ title: '+919840033333', body: 'Is Saturday ok?' }) }]);
  });

  it('stops after signing out, and forgets a device the browser dropped', async () => {
    await api('POST', '/push/subscribe', device);
    await ctx.prisma.authSession.updateMany({ data: { revokedAt: new Date() } });
    await receive('p2', 'Hi');
    expect(sent).toHaveLength(0);
    admin = await loginAs(ctx, 'ADMIN');
    gone = true;
    await receive('p3', 'Hi again');
    expect(await ctx.prisma.pushSubscription.count()).toBe(0);
  });

  it('is for the Admin only, and only takes a browser push address', async () => {
    const coach = await loginAs(ctx, 'SUPER_COACH');
    expect((await api('POST', '/push/subscribe', device, coach)).statusCode).toBe(403);
    expect((await api('POST', '/push/subscribe', { ...device, endpoint: 'https://internal.example.com/x' })).statusCode).toBe(400);
  });
});
