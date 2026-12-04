import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { pageSchema } from '../../core/pagination.js';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import type { CoachSensitiveService } from './coach-sensitive.service.js';
import { viewerOf, type CoachService } from './coach.service.js';
import {
  auditItemSchema,
  coachListQuery,
  coachSchema,
  confirmedBody,
  createCoachInput,
  idParams,
  sensitiveInput,
  sensitiveQuery,
  sensitiveSchema,
  updateCoachInput,
} from './coach.schemas.js';

/**
 * /api/v1/coaches (docs/design/modules/04_coaches.md). Reads need `coach:read` and are scoped by who is asking
 * (admin all, super coach without personal data, coach only themselves); writes need `coach:write`.
 */
export const coachRoutes: FastifyPluginAsyncZod<{ coachService: CoachService; coachSensitiveService: CoachSensitiveService }> = async (
  app,
  { coachService, coachSensitiveService },
) => {
  const read = requirePermission('coach:read');
  const write = requirePermission('coach:write');

  app.get('/', { preHandler: read, schema: { querystring: coachListQuery, response: { 200: pageSchema(coachSchema) } } }, async (request) =>
    coachService.list(viewerOf(getAuth(request)), request.query),
  );

  app.get('/:id', { preHandler: read, schema: { params: idParams, response: { 200: coachSchema } } }, async (request) =>
    coachService.get(viewerOf(getAuth(request)), request.params.id),
  );

  app.post(
    '/',
    { preHandler: write, schema: { body: createCoachInput, response: { 201: z.object({ coach: coachSchema, inviteUrl: z.string() }) } } },
    async (request, reply) => reply.status(201).send(await coachService.create(getAuth(request), request.body)),
  );

  app.patch('/:id', { preHandler: write, schema: { params: idParams, body: updateCoachInput, response: { 200: coachSchema } } }, async (request) =>
    coachService.update(getAuth(request), request.params.id, request.body),
  );

  app.post('/:id/deactivate', { preHandler: write, schema: { params: idParams, body: confirmedBody, response: { 200: coachSchema } } }, async (request) =>
    coachService.deactivate(getAuth(request), request.params.id, request.body),
  );

  app.post('/:id/reactivate', { preHandler: write, schema: { params: idParams, body: confirmedBody, response: { 200: coachSchema } } }, async (request) =>
    coachService.reactivate(getAuth(request), request.params.id, request.body),
  );

  app.get('/:id/audit', { preHandler: requirePermission('audit:read'), schema: { params: idParams, response: { 200: z.object({ items: z.array(auditItemSchema) }) } } }, async (request) => ({
    items: await coachService.history(request.params.id),
  }));

  app.post('/:id/invite', { preHandler: write, schema: { params: idParams, response: { 200: z.object({ inviteUrl: z.string() }) } } }, async (request) =>
    coachService.resendInvite(getAuth(request), request.params.id),
  );

  app.get(
    '/:id/sensitive',
    { preHandler: requirePermission('coach_sensitive:read'), schema: { params: idParams, querystring: sensitiveQuery, response: { 200: sensitiveSchema } } },
    async (request) => {
      const auth = getAuth(request);
      return coachSensitiveService.read(auth, viewerOf(auth), request.params.id, request.query.reveal);
    },
  );

  app.put(
    '/:id/sensitive',
    { preHandler: requirePermission('coach_sensitive:write'), schema: { params: idParams, body: sensitiveInput, response: { 200: z.object({ ok: z.literal(true) }) } } },
    async (request) => {
      const { confirm, reason, ...kyc } = request.body;
      await coachSensitiveService.write(getAuth(request), request.params.id, kyc, { confirm, reason });
      return { ok: true as const };
    },
  );
};
