import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import { idParams, isoDate, uuid } from '../scheduling/scheduling.schemas.js';
import type { CompensationService } from './compensation.service.js';

const kid = z.object({ id: uuid, code: z.string(), name: z.string() });
const named = z.object({ id: uuid, name: z.string() });
const CREDIT_STATUSES = ['AVAILABLE', 'USED', 'EXPIRED', 'VOID'] as const;
const BOOKING_STATUSES = ['CONFIRMED', 'CANCELLED', 'ATTENDED', 'MISSED'] as const;

const creditSchema = z.object({
  id: uuid, status: z.enum(CREDIT_STATUSES), expiresOn: isoDate, createdAt: z.date(), child: kid, spendable: z.boolean(),
  missed: z.object({ sessionId: uuid, sessionDate: isoDate, batchName: z.string() }),
});
const bookingSchema = z.object({
  id: uuid, status: z.enum(BOOKING_STATUSES), cancelReason: z.string().nullable(), createdAt: z.date(), child: kid,
  missed: z.object({ sessionDate: isoDate, batchName: z.string() }),
  session: z.object({
    id: uuid, status: z.enum(['SCHEDULED', 'COMPLETED', 'CANCELLED', 'RESCHEDULED', 'HOLIDAY']), sessionDate: isoDate, startAt: z.date(), endAt: z.date(),
    batch: named, center: named, program: named, coaches: z.array(z.string()),
  }),
});
// F-08: lists come a page at a time, with the total, so nothing is cut off silently.
const paging = { page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(500).default(100) };
const paged = { total: z.number().int(), page: z.number().int(), limit: z.number().int() };
const eligibleSchema = z.object({
  balance: z.number().int(),
  sessions: z.array(z.object({ sessionId: uuid, sessionDate: isoDate, startAt: z.date(), endAt: z.date(), batch: named, center: named, program: named, seatsLeft: z.number().int(), coaches: z.array(z.string()), renewedClass: z.boolean() })),
});

/** /api/v1/compensation-credits and /compensations (LLD 2.7). The Admin decides; the Super Coach can read the bookings. */
export const compensationRoutes: FastifyPluginAsyncZod<{ compensationService: CompensationService }> = async (app, { compensationService }) => {
  const admin = requirePermission('comp:decide');

  app.get(
    '/compensations/summary',
    {
      preHandler: requirePermission('comp:summary'),
      schema: {
        querystring: z.object({ centerId: uuid }),
        response: { 200: z.object({ pendingAllocations: z.number().int(), availableSlots: z.number().int(), scheduled: z.number().int(), completed: z.number().int() }) },
      },
    },
    async (request) => compensationService.centerSummary(request.query.centerId),
  );

  app.get('/compensation-credits', { preHandler: admin, schema: { querystring: z.object({ childId: uuid.optional(), status: z.enum(CREDIT_STATUSES).optional(), ...paging }), response: { 200: z.object({ items: z.array(creditSchema), ...paged }) } } },
    async (request) => compensationService.credits(request.query));

  app.get('/compensations/eligible-sessions', { preHandler: admin, schema: { querystring: z.object({ childId: uuid, creditId: uuid.optional(), bookingId: uuid.optional() }), response: { 200: eligibleSchema } } },
    async (request) => compensationService.eligibleSessions(request.query.childId, request.query));

  app.get('/compensations', { preHandler: requirePermission('comp:read'), schema: { querystring: z.object({ childId: uuid.optional(), centerId: uuid.optional(), status: z.enum(BOOKING_STATUSES).optional(), from: isoDate.optional(), to: isoDate.optional(), ...paging }), response: { 200: z.object({ items: z.array(bookingSchema), ...paged }) } } },
    async (request) => compensationService.bookings(request.query));

  app.post('/compensations', { preHandler: admin, schema: { body: z.object({ childId: uuid, sessionId: uuid, creditId: uuid.optional(), moveRegular: z.boolean().default(false) }), response: { 201: z.object({ id: uuid }) } } },
    async (request, reply) => reply.status(201).send(await compensationService.assign(getAuth(request), request.body.childId, request.body.sessionId, request.body.creditId, request.body.moveRegular)));

  app.post('/compensations/:id/move', { preHandler: admin, schema: { params: idParams, body: z.object({ sessionId: uuid, moveRegular: z.boolean().default(false) }), response: { 201: z.object({ id: uuid }) } } },
    async (request, reply) => reply.status(201).send(await compensationService.move(getAuth(request), request.params.id, request.body.sessionId, request.body.moveRegular)));

  app.post('/compensations/:id/cancel', { preHandler: admin, schema: { params: idParams, body: z.object({ reason: z.string().trim().min(3).max(500) }), response: { 200: z.object({ ok: z.literal(true) }) } } },
    async (request) => {
      await compensationService.cancel(getAuth(request), request.params.id, request.body.reason);
      return { ok: true as const };
    });
};
