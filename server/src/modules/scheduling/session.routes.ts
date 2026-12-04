import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { confirmedChangeSchema } from '../../core/pagination.js';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import { SESSION_STATUSES, clockTime, idParams, isoDate, sessionDetailSchema, sessionSchema, uuid } from './scheduling.schemas.js';
import type { SessionService } from './session.service.js';

/** /api/v1/sessions (LLD 2.5). Reads: `schedule:read`. Cancel/reschedule: `session:event` (admin). */
export const sessionRoutes: FastifyPluginAsyncZod<{ sessionService: SessionService }> = async (app, { sessionService }) => {
  app.get(
    '/',
    {
      preHandler: requirePermission('schedule:read'),
      schema: {
        querystring: z.object({
          from: isoDate, to: isoDate, centerId: uuid.optional(), batchId: uuid.optional(), programId: uuid.optional(), status: z.enum(SESSION_STATUSES).optional(),
        }),
        response: { 200: z.object({ items: z.array(sessionSchema) }) },
      },
    },
    async (request) => ({ items: await sessionService.list(request.query) }),
  );

  app.get('/:id', { preHandler: requirePermission('schedule:read'), schema: { params: idParams, response: { 200: sessionDetailSchema } } },
    async (request) => sessionService.get(request.params.id));

  app.post(
    '/:id/cancel',
    {
      preHandler: requirePermission('session:event'),
      schema: {
        params: idParams,
        body: confirmedChangeSchema.extend({ grantCompCredit: z.boolean().optional() }),
        response: { 200: sessionDetailSchema },
      },
    },
    async (request) => {
      const { confirm, reason, grantCompCredit } = request.body;
      await sessionService.cancel(getAuth(request), request.params.id, { confirm, reason }, { grantCompCredit });
      return sessionService.get(request.params.id);
    },
  );

  app.post(
    '/:id/reschedule',
    {
      preHandler: requirePermission('session:event'),
      schema: {
        params: idParams,
        body: confirmedChangeSchema.extend({ date: isoDate, startTime: clockTime, endTime: clockTime.optional() }),
        response: { 200: z.object({ from: sessionDetailSchema, to: sessionDetailSchema }) },
      },
    },
    async (request) => {
      const { confirm, reason, date, startTime, endTime } = request.body;
      const { from, to } = await sessionService.reschedule(getAuth(request), request.params.id, { confirm, reason }, { date, startTime, endTime });
      return { from: await sessionService.get(from.id), to: await sessionService.get(to.id) };
    },
  );
};
