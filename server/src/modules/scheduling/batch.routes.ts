import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { confirmedChangeSchema, pageSchema, paginationQuerySchema } from '../../core/pagination.js';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import type { BatchService } from './batch.service.js';
import { BATCH_STATUSES, batchRosterSchema, batchSchema, waitlistSchema, clockTime, idParams, isoDate, uuid } from './scheduling.schemas.js';

const batchFields = {
  programId: uuid,
  centerId: uuid,
  name: z.string().trim().min(2).max(120).optional(),
  daysOfWeek: z.array(z.number().int()).max(14),
  startTime: clockTime,
  endTime: clockTime,
  capacity: z.number().int(),
  validFrom: isoDate,
  validTo: isoDate.nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  ageLabel: z.string().trim().max(60).nullable().optional(),
  level: z.string().trim().max(40).nullable().optional(),
  defaultCoachId: uuid.nullable().optional(),
  defaultCoach2Id: uuid.nullable().optional(),
  kidsPerCoach: z.number().int().min(1).max(50).nullable().optional(),
  sessionsPerTerm: z.number().int().min(1).max(200).nullable().optional(),
};

/** /api/v1/batches (LLD 2.5). Reads: `schedule:read`. Writes: `master:write` (admin). */
export const batchRoutes: FastifyPluginAsyncZod<{ batchService: BatchService }> = async (app, { batchService }) => {
  app.get(
    '/',
    {
      preHandler: requirePermission('schedule:read'),
      schema: {
        querystring: paginationQuerySchema.extend({ centerId: uuid.optional(), programId: uuid.optional(), status: z.enum(BATCH_STATUSES).optional() }),
        response: { 200: pageSchema(batchSchema) },
      },
    },
    async (request) => batchService.list(request.query),
  );

  app.get('/:id', { preHandler: requirePermission('schedule:read'), schema: { params: idParams, response: { 200: batchSchema } } },
    async (request) => batchService.get(request.params.id));

  app.get(
    '/:id/roster',
    { preHandler: requirePermission('schedule:read', 'customer:list'), schema: { params: idParams, response: { 200: batchRosterSchema } } },
    async (request) => ({ items: await batchService.roster(request.params.id) }),
  );

  app.get(
    '/:id/waitlist',
    { preHandler: requirePermission('schedule:read', 'customer:list'), schema: { params: idParams, response: { 200: waitlistSchema } } },
    async (request) => ({ items: await batchService.waitlist(request.params.id) }),
  );

  app.post(
    '/:id/waitlist',
    { preHandler: requirePermission('customer:list', 'enrolment:write'), schema: { params: idParams, body: z.object({ childId: uuid }), response: { 204: z.null() } } },
    async (request, reply) => {
      await batchService.addToWaitlist(getAuth(request), request.params.id, request.body.childId);
      return reply.status(204).send(null);
    },
  );

  app.delete(
    '/:id/waitlist/:childId',
    { preHandler: requirePermission('customer:list', 'enrolment:write'), schema: { params: idParams.extend({ childId: uuid }), response: { 204: z.null() } } },
    async (request, reply) => {
      await batchService.removeFromWaitlist(getAuth(request), request.params.id, request.params.childId);
      return reply.status(204).send(null);
    },
  );

  app.post(
    '/',
    {
      preHandler: requirePermission('master:write'),
      schema: {
        body: z.object(batchFields),
        response: { 201: z.object({ batch: batchSchema, generatedSessions: z.number().int() }) },
      },
    },
    async (request, reply) => {
      const { validTo, ...rest } = request.body;
      return reply.status(201).send(await batchService.create(getAuth(request), { ...rest, validTo: validTo ?? null }));
    },
  );

  app.patch(
    '/:id',
    {
      preHandler: requirePermission('master:write'),
      schema: {
        params: idParams,
        body: confirmedChangeSchema.extend({ ...z.object(batchFields).partial().shape, status: z.enum(['ACTIVE', 'PAUSED']).optional() }).refine(
          (b) => Object.keys(b).some((k) => k !== 'confirm' && k !== 'reason'),
          'Nothing to update',
        ),
        response: { 200: z.object({ batch: batchSchema, removedSessions: z.number().int(), addedSessions: z.number().int() }) },
      },
    },
    async (request) => {
      const { confirm, reason, ...changes } = request.body;
      return batchService.update(getAuth(request), request.params.id, changes, { confirm, reason });
    },
  );

  app.post(
    '/:id/close',
    { preHandler: requirePermission('master:write'), schema: { params: idParams, body: confirmedChangeSchema, response: { 200: batchSchema } } },
    async (request) => batchService.close(getAuth(request), request.params.id, request.body),
  );
};
