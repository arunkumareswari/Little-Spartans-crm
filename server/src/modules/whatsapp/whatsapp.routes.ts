import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { confirmedChangeSchema } from '../../core/pagination.js';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import type { WhatsappService } from './whatsapp.service.js';
import { MEDIA_BODY_LIMIT } from './whatsapp-media.js';
import type { WhatsappCampaignService } from './whatsapp-campaign.service.js';
import { AUTOMATION_KEYS, type WhatsappAutomationService } from './whatsapp-automation.service.js';

const connectionSchema = z.object({
  status: z.enum(['NOT_CONNECTED', 'CONNECTED', 'ERROR']),
  phoneNumberId: z.string().nullable(),
  wabaId: z.string().nullable(),
  hasAccessToken: z.boolean(),
  hasAppSecret: z.boolean(),
  displayPhone: z.string().nullable(),
  verifiedName: z.string().nullable(),
  qualityRating: z.string().nullable(),
  lastCheckedAt: z.date().nullable(),
  lastError: z.string().nullable(),
  webhookUrl: z.string(),
  verifyToken: z.string(),
});

const STATUSES = ['QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'RECEIVED'] as const;

const messageSchema = z.object({
  id: z.string().uuid(),
  direction: z.enum(['OUTBOUND', 'INBOUND']),
  phoneE164: z.string(),
  parentId: z.string().uuid().nullable(),
  kind: z.enum(['TEMPLATE', 'TEXT']),
  templateName: z.string().nullable(),
  params: z.array(z.string()).nullable(),
  body: z.string().nullable(),
  mediaType: z.string().nullable(),
  mediaName: z.string().nullable(),
  status: z.enum(STATUSES),
  errorCode: z.string().nullable(),
  errorText: z.string().nullable(),
  attempts: z.number().int(),
  createdAt: z.date(),
  sentAt: z.date().nullable(),
  deliveredAt: z.date().nullable(),
  readAt: z.date().nullable(),
  failedAt: z.date().nullable(),
});

const chatSchema = z.object({
  id: z.string().uuid(),
  phoneE164: z.string(),
  parentName: z.string().nullable(),
  leadName: z.string().nullable(),
  contactName: z.string().nullable(),
  profileName: z.string().nullable(),
  kidNames: z.array(z.string()),
  lastInboundAt: z.date().nullable(),
  lastAt: z.date(),
  lastDirection: z.enum(['OUTBOUND', 'INBOUND']),
  lastStatus: z.enum(STATUSES),
  lastBody: z.string().nullable(),
  lastMediaType: z.string().nullable(),
  lastTemplateName: z.string().nullable(),
  replyUntil: z.date(),
  unread: z.number().int(),
});

const templateSchema = z.object({
  name: z.string(),
  language: z.string(),
  category: z.string(),
  status: z.enum(['APPROVED', 'PENDING', 'REJECTED', 'PAUSED', 'DISABLED']),
  body: z.string(),
  paramCount: z.number().int(),
  rejectedReason: z.string().nullable(),
  unsupportedReason: z.string().nullable(),
  needsDocument: z.boolean(),
  header: z.enum(['image', 'video', 'document']).nullable(),
  fileName: z.string().nullable(),
  automations: z.array(z.string()),
  fileLocked: z.boolean(),
  params: z.array(z.object({ source: z.string(), text: z.string().optional() })),
  syncedAt: z.date(),
});

const audienceSchema = z.object({
  centerId: z.string().uuid().optional(),
  programId: z.string().uuid().optional(),
  batchId: z.string().uuid().optional(),
  kidStatus: z.enum(['ACTIVE', 'PENDING', 'ALL']).default('ACTIVE'),
  fee: z.enum(['not_paid', 'overdue', 'renewal']).optional(),
  perKid: z.boolean().optional(),
  offerId: z.string().uuid().optional(),
});

const paramSchema = z.object({ source: z.string().trim().min(1).max(40), text: z.string().trim().max(500).optional() });

const campaignSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  audienceLabel: z.string(),
  templateName: z.string(),
  templateLanguage: z.string(),
  status: z.enum(['SCHEDULED', 'SENDING', 'COMPLETED', 'CANCELLED', 'PAUSED']),
  pausedReason: z.string().nullable(),
  retargetOfId: z.string().uuid().nullable(),
  scheduledAt: z.date(),
  startedAt: z.date().nullable(),
  recipientCount: z.number().int(),
  skippedCount: z.number().int(),
  counts: z.object({ queued: z.number().int(), sent: z.number().int(), delivered: z.number().int(), read: z.number().int(), replied: z.number().int(), failed: z.number().int() }),
  createdAt: z.date(),
});

const templateNameSchema = z.string().trim().regex(/^[a-z0-9_]{1,512}$/, 'Template names are lower case letters, digits and _');
const languageSchema = z.string().trim().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, 'A language code like en or en_US');
const paramsSchema = z.array(z.string().max(1024)).max(20).default([]);

/** Meta ids are digits; tokens and secrets are long opaque strings. */
const metaId = z.string().trim().regex(/^\d{5,30}$/, 'Use the numeric id from Meta');
const secret = z.string().trim().min(16).max(1024);

/** /api/v1/whatsapp. Connecting and the test message need `whatsapp:connect`; reading messages needs `whatsapp:read`. */
export const whatsappRoutes: FastifyPluginAsyncZod<{ whatsappService: WhatsappService; campaigns: WhatsappCampaignService; automations: WhatsappAutomationService }> = async (
  app,
  { whatsappService, campaigns, automations },
) => {
  app.get('/connection', { preHandler: requirePermission('whatsapp:connect'), schema: { response: { 200: connectionSchema } } }, async () => whatsappService.connection());

  app.put(
    '/connection',
    {
      preHandler: requirePermission('whatsapp:connect'),
      schema: { body: z.object({ phoneNumberId: metaId, wabaId: metaId, accessToken: secret.optional(), appSecret: secret.optional() }), response: { 200: connectionSchema } },
    },
    async (request) => whatsappService.connect(getAuth(request), request.body),
  );

  app.post('/connection/check', { preHandler: requirePermission('whatsapp:connect'), schema: { response: { 200: connectionSchema } } }, async () => whatsappService.check());

  app.post(
    '/connection/disconnect',
    { preHandler: requirePermission('whatsapp:connect'), schema: { body: confirmedChangeSchema, response: { 200: connectionSchema } } },
    async (request) => whatsappService.disconnect(getAuth(request), request.body.reason),
  );

  app.post(
    '/test-message',
    {
      preHandler: requirePermission('whatsapp:connect'),
      schema: {
        body: z.object({
          to: z.string().trim().min(8).max(20),
          templateName: templateNameSchema.default('hello_world'),
          language: languageSchema.default('en_US'),
          params: paramsSchema,
        }),
        response: { 200: messageSchema },
      },
    },
    async (request) => whatsappService.sendTest(getAuth(request), request.body),
  );

  app.get(
    '/messages',
    {
      preHandler: requirePermission('whatsapp:read'),
      schema: {
        querystring: z.object({
          direction: z.enum(['OUTBOUND', 'INBOUND']).optional(),
          status: z.enum(STATUSES).optional(),
          parentId: z.string().uuid().optional(),
          cursor: z.string().uuid().optional(),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        }),
        response: { 200: z.object({ items: z.array(messageSchema), nextCursor: z.string().uuid().nullable() }) },
      },
    },
    async (request) => whatsappService.messages(request.query),
  );

  // Inbox: the people who wrote to us, one conversation, and an answer in our own words.
  const chatParams = z.object({ id: z.string().uuid() });
  app.get('/chats', { preHandler: requirePermission('whatsapp:read'), schema: { response: { 200: z.object({ items: z.array(chatSchema) }) } } }, async () => ({ items: await whatsappService.chats() }));
  app.get(
    '/chats/:id',
    { preHandler: requirePermission('whatsapp:read'), schema: { params: chatParams, response: { 200: z.object({ chat: chatSchema, messages: z.array(messageSchema) }) } } },
    async (request) => whatsappService.chat(request.params.id),
  );
  app.post('/chats/:id/read', { preHandler: requirePermission('whatsapp:read'), schema: { params: chatParams, response: { 200: chatSchema } } }, async (request) =>
    whatsappService.markRead(request.params.id),
  );
  // What a template sent from this chat can be filled with, per kid or enquiry of the number.
  app.get(
    '/chats/:id/values',
    { preHandler: requirePermission('announcement:send'), schema: { params: chatParams, response: { 200: z.object({ items: z.array(z.object({ name: z.string(), enquiry: z.boolean(), values: z.record(z.string()) })) }) } } },
    async (request) => ({ items: await automations.valuesFor(await whatsappService.chatPhone(request.params.id)) }),
  );
  app.put(
    '/chats/:id/name',
    { preHandler: requirePermission('announcement:send'), schema: { params: chatParams, body: z.object({ name: z.string().trim().max(80) }), response: { 200: chatSchema } } },
    async (request) => whatsappService.nameChat(getAuth(request), request.params.id, request.body.name),
  );
  app.post(
    '/chats/:id/reply',
    { preHandler: requirePermission('announcement:send'), schema: { params: chatParams, body: z.object({ body: z.string().trim().min(1).max(4096) }), response: { 200: messageSchema } } },
    async (request) => whatsappService.reply(getAuth(request), request.params.id, request.body.body),
  );
  app.post(
    '/chats/:id/media',
    {
      preHandler: requirePermission('announcement:send'),
      bodyLimit: MEDIA_BODY_LIMIT,
      schema: { params: chatParams, body: z.object({ name: z.string().max(300), data: z.string().min(30), caption: z.string().trim().max(1024).default('') }), response: { 200: messageSchema } },
    },
    async (request) => whatsappService.reply(getAuth(request), request.params.id, request.body.caption, { name: request.body.name, data: request.body.data }),
  );
  app.post(
    '/chats/:id/template',
    { preHandler: requirePermission('announcement:send'), schema: { params: chatParams, body: z.object({ templateName: templateNameSchema, language: languageSchema, params: paramsSchema }), response: { 200: messageSchema } } },
    async (request) => whatsappService.replyTemplate(getAuth(request), request.params.id, request.body),
  );
  app.get('/messages/:id/media', { preHandler: requirePermission('whatsapp:read'), schema: { params: chatParams } }, async (request, reply) => {
    const { data, contentType, name } = await whatsappService.media(request.params.id);
    return reply.type(contentType).header('Cache-Control', 'private, no-store').header('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(name)}`).send(data);
  });

  app.get('/templates/file', { preHandler: requirePermission('whatsapp:read'), schema: { querystring: z.object({ name: templateNameSchema, language: languageSchema }) } }, async (request, reply) => {
    const { data, contentType, name } = await campaigns.templateFile(request.query.name, request.query.language);
    return reply.type(contentType).header('Cache-Control', 'private, no-store').header('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(name)}`).send(data);
  });

  // Templates: our copy of the account's templates; "Sync from Meta" refreshes it.
  app.get('/templates', { preHandler: requirePermission('whatsapp:read'), schema: { response: { 200: z.object({ items: z.array(templateSchema) }) } } }, async () => ({
    items: await campaigns.templates(),
  }));
  app.post('/templates/sync', { preHandler: requirePermission('template:write'), schema: { response: { 200: z.object({ items: z.array(templateSchema) }) } } }, async (request) => ({
    items: await campaigns.syncTemplates(getAuth(request)),
  }));

  app.put(
    '/templates/mapping',
    {
      preHandler: requirePermission('template:write'),
      bodyLimit: MEDIA_BODY_LIMIT,
      schema: {
        body: z.object({ name: z.string().min(1).max(512), language: z.string().min(2).max(20), params: z.array(z.object({ source: z.string().max(40), text: z.string().max(200).optional() })).max(20), file: z.object({ name: z.string().max(300), data: z.string().min(30) }).optional() }),
        response: { 200: z.object({ items: z.array(templateSchema) }) },
      },
    },
    async (request) => ({ items: await campaigns.saveMapping(getAuth(request), request.body) }),
  );

  // Automations: receipt, welcome, fee due reminder, overdue alert.
  const automationSchema = z.object({
    key: z.enum(AUTOMATION_KEYS),
    enabled: z.boolean(),
    enabledAt: z.date().nullable(),
    templateName: z.string().nullable(),
    templateLanguage: z.string().nullable(),
    params: z.array(z.object({ source: z.string(), text: z.string().optional() })),
    offsetDays: z.number().int(),
    sources: z.array(z.string()),
    last30: z.object({ queued: z.number().int(), sent: z.number().int(), delivered: z.number().int(), read: z.number().int(), failed: z.number().int() }),
  });
  app.get('/automations', { preHandler: requirePermission('whatsapp:read'), schema: { response: { 200: z.object({ items: z.array(automationSchema) }) } } }, async () => ({
    items: await automations.list(),
  }));
  app.put(
    '/automations/:key',
    {
      preHandler: requirePermission('announcement:send'),
      schema: {
        params: z.object({ key: z.enum(AUTOMATION_KEYS) }),
        body: z.object({
          enabled: z.boolean(),
          templateName: z.string().trim().min(1).max(512).optional(),
          language: z.string().trim().min(2).max(10).optional(),
          params: z.array(z.object({ source: z.string().max(40), text: z.string().trim().max(500).optional() })).max(20).default([]),
          offsetDays: z.number().int().min(0).max(60).optional(),
        }),
        response: { 200: automationSchema },
      },
    },
    async (request) => automations.update(getAuth(request), request.params.key, request.body),
  );

  // Campaigns.
  app.post(
    '/campaigns/preview',
    {
      preHandler: requirePermission('whatsapp:read'),
      schema: {
        body: z.object({
          audience: audienceSchema,
          params: z.array(paramSchema).max(20).default([]),
          /** The picked template: its category decides which consent counts. */
          templateName: z.string().trim().min(1).max(512).optional(),
          language: z.string().trim().min(2).max(10).optional(),
        }),
        response: { 200: z.object({ recipients: z.number().int(), skippedNoConsent: z.number().int(), skippedPaused: z.number().int(), skippedMissing: z.number().int(), missing: z.array(z.string()), sample: z.object({ parentName: z.string(), values: z.array(z.string()) }).nullable() }) },
      },
    },
    async (request) => {
      const { audience, params, templateName, language } = request.body;
      return campaigns.preview(audience, params, templateName && language ? { name: templateName, language } : undefined);
    },
  );
  app.get('/campaigns', { preHandler: requirePermission('whatsapp:read'), schema: { response: { 200: z.object({ items: z.array(campaignSchema) }) } } }, async () => ({ items: await campaigns.list() }));
  app.post(
    '/campaigns',
    {
      preHandler: requirePermission('announcement:send'),
      bodyLimit: MEDIA_BODY_LIMIT,
      schema: {
        body: z.object({
          name: z.string().trim().min(3, 'Give the campaign a name').max(80),
          audience: audienceSchema,
          templateName: z.string().trim().min(1).max(512),
          language: z.string().trim().min(2).max(10),
          params: z.array(paramSchema).max(20),
          /** Left out: send now. */
          scheduledAt: z.coerce.date().optional(),
          /** For a template with a photo, video or PDF header: a data URL. */
          file: z.object({ name: z.string().max(300), data: z.string().min(30) }).optional(),
        }),
        response: { 200: campaignSchema },
      },
    },
    async (request) => campaigns.create(getAuth(request), request.body),
  );
  app.get(
    '/campaigns/:id/recipients',
    {
      preHandler: requirePermission('whatsapp:read'),
      schema: {
        params: z.object({ id: z.string().uuid() }),
        response: {
          200: z.object({
            campaign: campaignSchema,
            items: z.array(
              z.object({
                messageId: z.string().uuid(),
                parentId: z.string().uuid().nullable(),
                parentName: z.string().nullable(),
                phoneE164: z.string(),
                status: z.enum(STATUSES),
                errorText: z.string().nullable(),
                sentAt: z.date().nullable(),
                deliveredAt: z.date().nullable(),
                readAt: z.date().nullable(),
                failedAt: z.date().nullable(),
                repliedAt: z.date().nullable(),
                campaignsPaused: z.boolean(),
              }),
            ),
          }),
        },
      },
    },
    async (request) => campaigns.recipients(request.params.id),
  );
  app.post(
    '/campaigns/:id/resume',
    { preHandler: requirePermission('announcement:send'), schema: { params: z.object({ id: z.string().uuid() }), body: confirmedChangeSchema, response: { 200: campaignSchema } } },
    async (request) => campaigns.resume(getAuth(request), request.params.id, request.body.reason),
  );
  app.post(
    '/campaigns/:id/retarget',
    {
      preHandler: requirePermission('announcement:send'),
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: z.object({
          target: z.enum(['FAILED', 'NOT_READ', 'NOT_REPLIED']),
          name: z.string().trim().min(3).max(80).optional(),
          /** Left out: send now. */
          scheduledAt: z.coerce.date().optional(),
        }),
        response: { 200: campaignSchema },
      },
    },
    async (request) => campaigns.retarget(getAuth(request), request.params.id, request.body),
  );
  app.put(
    '/parents/:parentId/campaigns-paused',
    {
      preHandler: requirePermission('announcement:send'),
      schema: {
        params: z.object({ parentId: z.string().uuid() }),
        body: z.object({ paused: z.boolean(), reason: z.string().trim().min(3, 'Please give a reason').max(500) }),
        response: { 200: z.object({ parentId: z.string().uuid(), campaignsPaused: z.boolean() }) },
      },
    },
    async (request) => campaigns.setParentCampaignsPaused(getAuth(request), request.params.parentId, request.body.paused, request.body.reason),
  );
  app.post(
    '/campaigns/:id/cancel',
    { preHandler: requirePermission('announcement:send'), schema: { params: z.object({ id: z.string().uuid() }), body: confirmedChangeSchema, response: { 200: campaignSchema } } },
    async (request) => campaigns.cancel(getAuth(request), request.params.id, request.body.reason),
  );
};

/**
 * /api/v1/webhooks/whatsapp: called by Meta, so no session. GET is the one-time verify handshake; POST carries
 * delivery receipts and parents' messages, signed with the app secret over the RAW body (hence the buffer parser).
 */
export const whatsappWebhookRoutes: FastifyPluginAsyncZod<{ whatsappService: WhatsappService }> = async (app, { whatsappService }) => {
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'buffer', bodyLimit: 1024 * 1024 }, (_request, body, done) => done(null, body));

  app.get(
    '/',
    { schema: { querystring: z.object({ 'hub.mode': z.string().optional(), 'hub.verify_token': z.string().optional(), 'hub.challenge': z.string().max(200).optional() }) } },
    async (request, reply) => {
      const q = request.query;
      const challenge = await whatsappService.verifyWebhook(q['hub.mode'], q['hub.verify_token'], q['hub.challenge']);
      return reply.type('text/plain').send(challenge);
    },
  );

  app.post('/', async (request, reply) => {
    const raw = Buffer.isBuffer(request.body) ? request.body : Buffer.from('');
    const header = request.headers['x-hub-signature-256'];
    await whatsappService.receiveWebhook(raw, Array.isArray(header) ? header[0] : header);
    return reply.status(200).send({ ok: true });
  });
};
