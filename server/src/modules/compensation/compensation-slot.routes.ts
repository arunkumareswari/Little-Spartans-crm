import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { confirmedChangeSchema } from '../../core/pagination.js';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import { idParams, isoDate, uuid } from '../scheduling/scheduling.schemas.js';
import type { CompensationSlotService } from './compensation-slot.service.js';
import { idempotencyOf } from '../../plugins/idempotency.js';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');
const named = z.object({ id: uuid, name: z.string() });
const slotSchema = z.object({
  id: uuid, batchLabel: z.string(), date: isoDate, startTime: time, endTime: time, capacity: z.number().int(),
  center: named, program: named,
  children: z.array(z.object({ childId: uuid, code: z.string(), name: z.string(), note: z.string().nullable(), missedDate: isoDate })),
});

/** /api/v1/compensation-slots: Admin only. */
export const compensationSlotRoutes: FastifyPluginAsyncZod<{ compensationSlotService: CompensationSlotService }> = async (app, { compensationSlotService: slots }) => {
  const admin = requirePermission('comp:decide', 'master:write'); // slots stay the Admin's

  app.get('/', { preHandler: admin, schema: { response: { 200: z.object({ items: z.array(slotSchema) }) } } }, async () => ({ items: await slots.list() }));

  app.post(
    '/',
    {
      preHandler: admin,
      schema: {
        body: z.object({ centerId: uuid, programId: uuid, batchLabel: z.string().trim().min(1).max(80), date: isoDate, startTime: time, endTime: time, capacity: z.number().int().min(1).max(100) }),
        response: { 201: z.object({ id: uuid }) },
      },
    },
    async (request, reply) => reply.status(201).send(await slots.create(getAuth(request), request.body, idempotencyOf(request))),
  );

  app.post(
    '/:id/allocate',
    { preHandler: admin, schema: { params: idParams, body: z.object({ childId: uuid, note: z.string().trim().max(300).optional() }), response: { 201: z.object({ id: uuid }) } } },
    async (request, reply) => reply.status(201).send(await slots.allocate(getAuth(request), request.params.id, request.body.childId, request.body.note)),
  );

  app.post(
    '/:id/cancel',
    { preHandler: admin, schema: { params: idParams, body: confirmedChangeSchema, response: { 200: z.object({ released: z.number().int() }) } } },
    async (request) => slots.cancel(getAuth(request), request.params.id, request.body),
  );
};
