import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { confirmedChangeSchema } from '../../core/pagination.js';
import { getAuth, requireAuth, requirePermission } from '../../plugins/auth.js';
import type { HolidayService } from './holiday.service.js';
import { clockTime, HOLIDAY_REASONS, HOLIDAY_SCOPES, holidaySchema, idParams, isoDate, uuid } from './scheduling.schemas.js';

/** /api/v1/holidays (LLD 2.5). Anyone signed in can read; `master:write` (admin) declares and removes. */
export const holidayRoutes: FastifyPluginAsyncZod<{ holidayService: HolidayService }> = async (app, { holidayService }) => {
  app.get(
    '/',
    { preHandler: requireAuth, schema: { querystring: z.object({ from: isoDate, to: isoDate }), response: { 200: z.object({ items: z.array(holidaySchema) }) } } },
    async (request) => ({ items: await holidayService.list(request.query) }),
  );

  app.post(
    '/',
    {
      preHandler: requirePermission('master:write'),
      schema: {
        body: z.object({
          scope: z.enum(HOLIDAY_SCOPES),
          centerId: uuid.nullish(),
          batchId: uuid.nullish(),
          dateFrom: isoDate,
          dateTo: isoDate,
          reason: z.enum(HOLIDAY_REASONS),
          note: z.string().trim().max(200).nullish(),
          category: z.string().trim().max(60).nullish(),
          dryRun: z.boolean().optional(),
          moves: z.array(z.object({ sessionId: uuid, date: isoDate, startTime: clockTime })).max(200).optional(),
        }),
        response: {
          200: z.object({
            dryRun: z.literal(true),
            affectedSessions: z.number().int(),
            byCenter: z.array(z.object({ centerId: uuid, centerName: z.string(), count: z.number().int() })),
          }),
          201: z.object({ dryRun: z.literal(false), holiday: holidaySchema, affectedSessions: z.number().int(), movedSessions: z.number().int() }),
        },
      },
    },
    async (request, reply) => {
      const result = await holidayService.declare(getAuth(request), request.body);
      return reply.status(result.dryRun ? 200 : 201).send(result);
    },
  );

  app.delete(
    '/:id',
    { preHandler: requirePermission('master:write'), schema: { params: idParams, body: confirmedChangeSchema, response: { 204: z.null() } } },
    async (request, reply) => {
      await holidayService.remove(getAuth(request), request.params.id, request.body);
      return reply.status(204).send(null);
    },
  );
};
