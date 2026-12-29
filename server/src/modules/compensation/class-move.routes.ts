import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import { idParams } from '../scheduling/scheduling.schemas.js';
import type { ClassMoveService } from './class-move.service.js';

const uuid = z.string().uuid();
const named = z.object({ id: uuid, name: z.string() });
const child = z.object({ id: uuid, code: z.string(), name: z.string() });
const moveClass = z.object({
  sessionId: uuid, sessionDate: z.string(), startAt: z.coerce.date(), endAt: z.coerce.date(), status: z.string(),
  batch: named, center: named, program: named, coaches: z.array(z.string()),
});

/** /api/v1/class-moves: one class of a kid at another location. Admin and Super Coach (`class:move`). */
export const classMoveRoutes: FastifyPluginAsyncZod<{ classMoveService: ClassMoveService }> = async (app, { classMoveService }) => {
  const mover = requirePermission('class:move');
  app.get('/class-moves', { preHandler: mover, schema: { response: { 200: z.object({ items: z.array(z.object({ id: uuid, child, from: moveClass, to: moveClass })) }) } } }, async () => ({ items: await classMoveService.list() }));
  app.get('/class-moves/kids', { preHandler: mover, schema: { querystring: z.object({ search: z.string().trim().min(2).max(100) }), response: { 200: z.object({ items: z.array(z.object({ enrolmentId: uuid, child, batch: named, center: named, program: named, startDate: z.string(), endDate: z.string() })) }) } } }, async (request) => ({ items: await classMoveService.findKids(request.query.search) }));
  app.get('/class-moves/options', { preHandler: mover, schema: { querystring: z.object({ enrolmentId: uuid, fromSessionId: uuid.optional() }), response: { 200: z.object({ own: z.array(moveClass), other: z.array(moveClass.extend({ seatsLeft: z.number().int() })) }) } } }, async (request) => classMoveService.options(request.query.enrolmentId, request.query.fromSessionId));
  app.post('/class-moves', { preHandler: mover, schema: { body: z.object({ enrolmentId: uuid, fromSessionId: uuid, toSessionId: uuid }), response: { 201: z.object({ id: uuid }) } } }, async (request, reply) => reply.status(201).send(await classMoveService.move(getAuth(request), request.body)));
  app.post('/class-moves/:id/cancel', { preHandler: mover, schema: { params: idParams, response: { 200: z.object({ ok: z.literal(true) }) } } }, async (request) => {
    await classMoveService.cancel(getAuth(request), request.params.id);
    return { ok: true as const };
  });
};
