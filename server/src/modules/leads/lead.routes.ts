import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { pageSchema } from '../../core/pagination.js';
import type { preHandlerHookHandler } from 'fastify';
import { ForbiddenError } from '../../core/errors.js';
import { getAuth, getClearedAuth, requirePermission } from '../../plugins/auth.js';
import type { DemoService } from './demo.service.js';
import type { LeadService } from './lead.service.js';
import {
  assignCoachInput,
  coachOptionSchema,
  activityInput,
  activitySchema,
  bookDemoInput,
  cancelDemoInput,
  demoListQuery,
  demoOpeningSchema,
  demoOpeningsQuery,
  demoSchema,
  idParams,
  leadCountsSchema,
  leadDetailSchema,
  leadEditInput,
  leadListQuery,
  leadSchema,
  leadViewSchema,
  manualLeadInput,
  markDemoInput,
  demoSlotInput,
  stageInput,
} from './lead.schemas.js';
import { idempotencyOf } from '../../plugins/idempotency.js';

/** /api/v1/leads (LLD 2.3). Reads need `lead:read`, writes `lead:write`. */
export const leadRoutes: FastifyPluginAsyncZod<{ leadService: LeadService }> = async (app, { leadService }) => {
  app.get(
    '/',
    { preHandler: requirePermission('lead:read'), schema: { querystring: leadListQuery, response: { 200: pageSchema(leadViewSchema) } } },
    async (request) => leadService.list(request.query),
  );

  app.get('/counts', { preHandler: requirePermission('lead:read'), schema: { response: { 200: leadCountsSchema } } }, async () => leadService.counts());

  app.get(
    '/:id',
    { preHandler: requirePermission('lead:read'), schema: { params: idParams, response: { 200: leadDetailSchema } } },
    async (request) => leadService.get(request.params.id),
  );

  app.post(
    '/',
    { preHandler: requirePermission('lead:write'), schema: { body: manualLeadInput, response: { 201: leadSchema } } },
    async (request, reply) => reply.status(201).send(await leadService.create(getAuth(request), request.body, idempotencyOf(request))),
  );

  app.patch(
    '/:id',
    { preHandler: requirePermission('lead:write'), schema: { params: idParams, body: leadEditInput, response: { 200: leadSchema } } },
    async (request) => {
      const { version, ...changes } = request.body;
      return leadService.update(getAuth(request), request.params.id, version, changes);
    },
  );

  app.post(
    '/:id/activities',
    { preHandler: requirePermission('lead:write'), schema: { params: idParams, body: activityInput, response: { 201: activitySchema } } },
    async (request, reply) => reply.status(201).send(await leadService.logActivity(getAuth(request), request.params.id, request.body)),
  );

  app.post(
    '/:id/stage',
    { preHandler: requirePermission('lead:write'), schema: { params: idParams, body: stageInput, response: { 200: leadSchema } } },
    async (request) => leadService.changeStage(getAuth(request), request.params.id, request.body),
  );
};

/** The Admin (`demo:write`) or the coach the demo is given to (`demo:mark`; the service checks that). */
const markDemo: preHandlerHookHandler = async (request) => {
  const auth = getClearedAuth(request);
  if (!auth.permissions.has('demo:write') && !auth.permissions.has('demo:mark')) throw new ForbiddenError();
};

/** /api/v1/demos (LLD 2.3). Reads need `demo:read`, writes `demo:write`. */
export const demoRoutes: FastifyPluginAsyncZod<{ demoService: DemoService }> = async (app, { demoService }) => {
  app.get(
    '/',
    { preHandler: requirePermission('demo:read'), schema: { querystring: demoListQuery, response: { 200: pageSchema(demoSchema) } } },
    async (request) => demoService.list(request.query, getAuth(request)),
  );

  app.get(
    '/openings',
    { preHandler: requirePermission('demo:read'), schema: { querystring: demoOpeningsQuery, response: { 200: z.array(demoOpeningSchema) } } },
    async (request) => demoService.openings(request.query),
  );

  app.get(
    '/coaches',
    { preHandler: requirePermission('demo:read'), schema: { response: { 200: z.array(coachOptionSchema) } } },
    async () => demoService.listCoaches(),
  );

  app.get(
    '/:id',
    { preHandler: requirePermission('demo:read'), schema: { params: idParams, response: { 200: demoSchema } } },
    async (request) => demoService.get(request.params.id, getAuth(request)),
  );

  app.post(
    '/',
    { preHandler: requirePermission('demo:write'), schema: { body: bookDemoInput, response: { 201: demoSchema } } },
    async (request, reply) => reply.status(201).send(await demoService.book(getAuth(request), request.body)),
  );

  app.post(
    '/:id/reschedule',
    { preHandler: requirePermission('demo:write'), schema: { params: idParams, body: demoSlotInput, response: { 200: demoSchema } } },
    async (request) => demoService.reschedule(getAuth(request), request.params.id, request.body),
  );

  app.post(
    '/:id/cancel',
    { preHandler: requirePermission('demo:write'), schema: { params: idParams, body: cancelDemoInput, response: { 200: demoSchema } } },
    async (request) => demoService.cancel(getAuth(request), request.params.id, request.body),
  );

  app.post(
    '/:id/coach',
    { preHandler: requirePermission('demo:write'), schema: { params: idParams, body: assignCoachInput, response: { 200: demoSchema } } },
    async (request) => demoService.assignCoach(getAuth(request), request.params.id, request.body.coachId),
  );

  app.post(
    '/:id/mark',
    { preHandler: markDemo, schema: { params: idParams, body: markDemoInput, response: { 200: demoSchema } } },
    async (request) => demoService.mark(getAuth(request), request.params.id, request.body),
  );
};

export type { z };
