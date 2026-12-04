import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import { isoDate, uuid } from '../scheduling/scheduling.schemas.js';
import type { CoachAttendanceService } from './coach-attendance.service.js';

const rowSchema = z.object({
  session: z.object({ id: uuid, sessionDate: isoDate, startAt: z.date(), endAt: z.date(), batch: z.object({ id: uuid, name: z.string() }), center: z.object({ id: uuid, name: z.string() }) }),
  coach: z.object({ id: uuid, code: z.string(), name: z.string() }),
  role: z.string(),
  status: z.enum(['PRESENT', 'LATE', 'MISSED', 'UPCOMING']),
  checkInAt: z.date().nullable(),
  checkOutAt: z.date().nullable(),
});

/** /api/v1/coach-attendance (LLD 2.6). Photo proof is not part of this version (no media module yet). */
export const coachAttendanceRoutes: FastifyPluginAsyncZod<{ coachAttendanceService: CoachAttendanceService }> = async (app, { coachAttendanceService }) => {
  app.post(
    '/coach-attendance/check-in',
    {
      preHandler: requirePermission('coach_attendance:self'),
      schema: { body: z.object({ sessionId: uuid, lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional() }), response: { 200: z.object({ status: z.enum(['PRESENT', 'LATE']), checkInAt: z.date() }) } },
    },
    async (request) => coachAttendanceService.checkIn(getAuth(request), request.body.sessionId, { lat: request.body.lat, lng: request.body.lng }),
  );

  app.post(
    '/coach-attendance/check-out',
    { preHandler: requirePermission('coach_attendance:self'), schema: { body: z.object({ sessionId: uuid }), response: { 200: z.object({ checkOutAt: z.date() }) } } },
    async (request) => coachAttendanceService.checkOut(getAuth(request), request.body.sessionId),
  );

  app.get(
    '/coach-attendance',
    {
      preHandler: requirePermission('coach_attendance:read'),
      schema: { querystring: z.object({ from: isoDate, to: isoDate, coachId: uuid.optional() }), response: { 200: z.object({ items: z.array(rowSchema) }) } },
    },
    async (request) => ({ items: await coachAttendanceService.register(getAuth(request), request.query) }),
  );
};
