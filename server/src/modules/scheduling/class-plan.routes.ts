import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { FastifyRequest } from 'fastify';
import { ForbiddenError } from '../../core/errors.js';
import { getAuth, getClearedAuth, requirePermission } from '../../plugins/auth.js';
import type { ClassPlanService } from './class-plan.service.js';
import { clockTime, idParams, isoDate, uuid } from './scheduling.schemas.js';
import { idempotencyOf } from '../../plugins/idempotency.js';

const details = {
  title: z.string().trim().max(120).nullable().optional(),
  venue: z.string().trim().max(80).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
};
const nothing = z.null();

/** The Admin (`session:event`) or a coach (`session:complete`, own classes: the service checks that). */
async function requireCompleter(request: FastifyRequest): Promise<void> {
  const auth = getClearedAuth(request);
  if (!auth.permissions.has('session:event') && !auth.permissions.has('session:complete')) throw new ForbiddenError();
}

/** /api/v1/class-plan: extra classes, class details, day notes. Reads `schedule:read`, writes `session:event` (admin) or `session:plan` (Super Coach). */
export const classPlanRoutes: FastifyPluginAsyncZod<{ classPlanService: ClassPlanService }> = async (app, { classPlanService }) => {
  // The Admin (`session:event`) and the Super Coach (`session:plan`) add and plan classes; holidays, cancel and move stay Admin only.
  const write = async (request: FastifyRequest): Promise<void> => {
    const auth = getClearedAuth(request);
    if (!auth.permissions.has('session:event') && !auth.permissions.has('session:plan')) throw new ForbiddenError();
  };

  app.get(
    '/',
    {
      preHandler: requirePermission('schedule:read'),
      schema: {
        querystring: z.object({ from: isoDate, to: isoDate }),
        response: {
          200: z.object({
            details: z.array(z.object({ sessionId: uuid, title: z.string().nullable(), venue: z.string().nullable(), notes: z.string().nullable(), highlights: z.string().nullable() })),
            dayNotes: z.array(z.object({ date: isoDate, note: z.string() })),
          }),
        },
      },
    },
    async (request) => classPlanService.read(request.query.from, request.query.to),
  );

  app.post(
    '/sessions',
    {
      preHandler: write,
      schema: {
        body: z.object({ batchId: uuid, dates: z.array(isoDate).min(1).max(60), startTime: clockTime, endTime: clockTime, ...details }),
        response: { 201: z.object({ created: z.number().int(), sessionIds: z.array(uuid), skipped: z.array(z.object({ date: isoDate, reason: z.enum(['HOLIDAY', 'CLASH']) })) }) },
      },
    },
    async (request, reply) => reply.status(201).send(await classPlanService.addClasses(getAuth(request), request.body, idempotencyOf(request))),
  );

  app.post(
    '/copy-day',
    { preHandler: write, schema: { body: z.object({ from: isoDate, to: isoDate }), response: { 201: z.object({ created: z.number().int(), skipped: z.number().int() }) } } },
    async (request, reply) => reply.status(201).send(await classPlanService.copyDay(getAuth(request), request.body.from, request.body.to)),
  );

  app.put('/sessions/:id/details', { preHandler: write, schema: { params: idParams, body: z.object(details), response: { 204: nothing } } }, async (request, reply) => {
    await classPlanService.saveDetails(getAuth(request), request.params.id, request.body);
    return reply.status(204).send(null);
  });

  app.post('/sessions/:id/complete', { preHandler: requireCompleter, schema: { params: idParams, body: z.object({ highlights: z.string().trim().max(2000).optional(), notes: z.string().trim().max(2000).optional() }).nullish(), response: { 204: nothing } } }, async (request, reply) => {
    await classPlanService.complete(getAuth(request), request.params.id, request.body ?? {});
    return reply.status(204).send(null);
  });

  app.put('/day-notes/:date', { preHandler: write, schema: { params: z.object({ date: isoDate }), body: z.object({ note: z.string().max(2000) }), response: { 204: nothing } } }, async (request, reply) => {
    await classPlanService.saveDayNote(getAuth(request), request.params.date, request.body.note);
    return reply.status(204).send(null);
  });
};
