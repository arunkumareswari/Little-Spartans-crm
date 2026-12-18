import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { ForbiddenError } from '../../core/errors.js';
import { getAuth, getClearedAuth, requirePermission } from '../../plugins/auth.js';
import { idParams, isoDate, uuid } from '../scheduling/scheduling.schemas.js';
import type { LeaveService } from './leave.service.js';
import { LEAVE_STATUSES } from './leave.types.js';
import { idempotencyOf } from '../../plugins/idempotency.js';

/** Coaches (own leave), the Super Coach and the Admin can look; a parent cannot. */
async function requireLeaveReader(request: FastifyRequest): Promise<void> {
  const auth = getClearedAuth(request);
  if (!['leave:request', 'leave:review', 'leave:decide'].some((p) => auth.permissions.has(p as 'leave:request'))) throw new ForbiddenError();
}

const comment = z.string().trim().max(500);
const body = z.object({
  coachId: uuid.optional(), // LV-08: the Super Coach asking for a coach
  dateFrom: isoDate,
  dateTo: isoDate,
  leaveType: z.enum(['FULL_DAY', 'HALF_DAY']).default('FULL_DAY'),
  half: z.enum(['MORNING', 'EVENING']).optional(),
  reason: z.string().trim().min(3).max(500),
});
const leaveSchema = z.object({
  id: uuid, dateFrom: isoDate, dateTo: isoDate, leaveType: z.enum(['FULL_DAY', 'HALF_DAY']), half: z.enum(['MORNING', 'EVENING']).nullable(), reason: z.string(),
  status: z.enum(LEAVE_STATUSES), scComment: z.string().nullable(), scAt: z.date().nullable(), scByName: z.string().nullable(), adminComment: z.string().nullable(), adminAt: z.date().nullable(), adminByName: z.string().nullable(), createdAt: z.date(),
  coach: z.object({ id: uuid, code: z.string(), name: z.string() }),
});
const ok = z.object({ ok: z.literal(true) });

/** /api/v1/coach-leaves (LLD 2.9, BR-24, BR-25). */
export const leaveRoutes: FastifyPluginAsyncZod<{ leaveService: LeaveService }> = async (app, { leaveService }) => {
  app.get(
    '/coach-leaves',
    { preHandler: requireLeaveReader, schema: { querystring: z.object({ status: z.enum(LEAVE_STATUSES).optional(), coachId: uuid.optional(), from: isoDate.optional(), to: isoDate.optional() }), response: { 200: z.object({ items: z.array(leaveSchema) }) } } },
    async (request) => ({ items: await leaveService.list(getAuth(request), request.query) }),
  );

  app.get(
    '/coach-leaves/calendar',
    { preHandler: requirePermission('coach:read'), schema: { querystring: z.object({ from: isoDate, to: isoDate }), response: { 200: z.object({ items: z.array(leaveSchema) }) } } },
    async (request) => ({ items: await leaveService.calendar(request.query.from, request.query.to) }),
  );

  app.post('/coach-leaves', { preHandler: requirePermission('leave:request'), schema: { body, response: { 201: z.object({ id: uuid }) } } },
    async (request, reply) => reply.status(201).send({ id: await leaveService.request(getAuth(request), request.body, idempotencyOf(request)) }));

  app.patch('/coach-leaves/:id', { preHandler: requirePermission('leave:request'), schema: { params: idParams, body, response: { 200: ok } } },
    async (request) => {
      await leaveService.resubmit(getAuth(request), request.params.id, request.body);
      return { ok: true as const };
    });

  app.post(
    '/coach-leaves/:id/review',
    { preHandler: requirePermission('leave:review'), schema: { params: idParams, body: z.object({ decision: z.enum(['APPROVE', 'RECOMMEND', 'RETURN', 'REJECT']), comment: comment.optional() }), response: { 200: z.object({ conflicts: z.number().int() }) } } },
    async (request) => leaveService.review(getAuth(request), request.params.id, request.body),
  );

  app.post(
    '/coach-leaves/:id/decision',
    { preHandler: requirePermission('leave:decide'), schema: { params: idParams, body: z.object({ decision: z.enum(['APPROVE', 'REJECT']), comment: comment.optional() }), response: { 200: z.object({ conflicts: z.number().int() }) } } },
    async (request) => leaveService.decide(getAuth(request), request.params.id, request.body),
  );

  app.post('/coach-leaves/:id/cancel', { preHandler: requirePermission('leave:request'), schema: { params: idParams, response: { 200: ok } } },
    async (request) => {
      await leaveService.cancel(getAuth(request), request.params.id);
      return { ok: true as const };
    });
};
