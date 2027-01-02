import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import type { PushService } from './push.service.js';

// The server calls the address the browser gives, so only the browsers' own push services are accepted.
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
const endpoint = z.string().url().max(1000).refine((v) => v.startsWith('https://') && PUSH_HOSTS.test(new URL(v).hostname), 'Not a browser push address');

export const pushRoutes: FastifyPluginAsyncZod<{ pushService: PushService }> = async (app, { pushService }) => {
  app.get('/key', { preHandler: requirePermission('whatsapp:read'), schema: { response: { 200: z.object({ publicKey: z.string() }) } } }, async () => ({ publicKey: await pushService.publicKey() }));
  app.post(
    '/subscribe',
    { preHandler: requirePermission('whatsapp:read'), schema: { body: z.object({ endpoint, keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(10).max(100) }) }), response: { 200: z.object({ ok: z.boolean() }) } } },
    async (request) => {
      await pushService.subscribe(getAuth(request).userId, { endpoint: request.body.endpoint, ...request.body.keys });
      return { ok: true };
    },
  );
};
