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
  hasCheckInPhoto: z.boolean(),
  hasCheckOutPhoto: z.boolean(),
  checkInPhotoNote: z.string().nullable(),
  checkOutPhotoNote: z.string().nullable(),
  checkInLat: z.number().nullable(),
  checkInLng: z.number().nullable(),
  checkOutLat: z.number().nullable(),
  checkOutLng: z.number().nullable(),
  checkInPlace: z.string().nullable(),
  checkOutPlace: z.string().nullable(),
});

// A photo comes as a data URL; the base64 text of a 2 MB image is about 2.8 MB.
const PHOTO_BODY_LIMIT = 3_500_000;
const position = { lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional() };
const proof = { photo: z.string().max(3_000_000).optional(), exceptionReason: z.string().trim().max(300).optional() };

/** /api/v1/coach-attendance (LLD 2.6). A check-in or check-out may carry a photo (CA-06); it is read back only by its coach, the Super Coach and the Admin (CA-07). */
export const coachAttendanceRoutes: FastifyPluginAsyncZod<{ coachAttendanceService: CoachAttendanceService }> = async (app, { coachAttendanceService }) => {
  app.post(
    '/coach-attendance/check-in',
    {
      preHandler: requirePermission('coach_attendance:self'),
      bodyLimit: PHOTO_BODY_LIMIT,
      schema: { body: z.object({ sessionId: uuid, ...position, ...proof }), response: { 200: z.object({ status: z.enum(['PRESENT', 'LATE']), checkInAt: z.date() }) } },
    },
    async (request) => coachAttendanceService.checkIn(getAuth(request), request.body.sessionId, { lat: request.body.lat, lng: request.body.lng }, { photo: request.body.photo, exceptionReason: request.body.exceptionReason }),
  );

  app.post(
    '/coach-attendance/check-out',
    { preHandler: requirePermission('coach_attendance:self'), bodyLimit: PHOTO_BODY_LIMIT, schema: { body: z.object({ sessionId: uuid, ...position, ...proof }), response: { 200: z.object({ checkOutAt: z.date() }) } } },
    async (request) => coachAttendanceService.checkOut(getAuth(request), request.body.sessionId, { lat: request.body.lat, lng: request.body.lng }, { photo: request.body.photo, exceptionReason: request.body.exceptionReason }),
  );

  app.get(
    '/coach-attendance/:sessionId/:coachId/photo/:kind',
    { preHandler: requirePermission('coach_attendance:read'), schema: { params: z.object({ sessionId: uuid, coachId: uuid, kind: z.enum(['check-in', 'check-out']) }) } },
    async (request, reply) => {
      const { data, contentType } = await coachAttendanceService.photo(getAuth(request), request.params.sessionId, request.params.coachId, request.params.kind);
      return reply.type(contentType).header('Cache-Control', 'private, no-store').send(data);
    },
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
