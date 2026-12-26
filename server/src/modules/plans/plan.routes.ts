import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { confirmedChangeSchema } from '../../core/pagination.js';
import { getAuth, requireAuth, requirePermission } from '../../plugins/auth.js';
import type { PlanService } from './plan.service.js';

const money = z.number().int().min(0).max(1_000_000);
const pct = z.number().int().min(0).max(100);

const planInput = z.object({
  name: z.string().trim().min(2).max(80),
  priceInr: money,
  durationMonths: z.number().int().min(1).max(36),
  /** Left out on create: 4 weeks for each month. */
  paidWeeks: z.number().int().min(1).max(104).optional(),
  extraWeeks: z.number().int().min(0).max(52).default(0),
  compensationAllowed: z.boolean().default(true),
  registrationFeeInr: money,
  reportCardFeeInr: money.default(0),
  breakFeeInr: money.nullable().default(null),
  jerseyIncluded: z.boolean().default(false),
  jerseyFeeInr: money.nullable().default(null),
  batchCertificate: z.boolean().default(false),
  eventsDiscountPct: pct.default(0),
  freeClassFreeze: z.boolean().default(false),
  paymentWindowMonths: z.array(z.number().int().min(1).max(12)).max(12).default([]),
  windowEnforced: z.boolean().default(false),
  notes: z.string().trim().max(500).nullable().default(null),
  sortOrder: z.number().int().min(0).max(1000).default(0),
});

const planSchema = planInput.extend({
  id: z.string().uuid(),
  paidWeeks: z.number().int(),
  status: z.enum(['ACTIVE', 'INACTIVE']),
  createdAt: z.date(),
  updatedAt: z.date(),
});

const idParams = z.object({ id: z.string().uuid() });

/** /api/v1/membership-plans. Reads: any signed-in user (the rate card is public to staff). Writes: `plan:write` (admin). */
export const planRoutes: FastifyPluginAsyncZod<{ planService: PlanService }> = async (app, { planService }) => {
  app.get(
    '/',
    { preHandler: requireAuth, schema: { querystring: z.object({ status: z.enum(['ACTIVE', 'INACTIVE']).optional() }), response: { 200: z.object({ items: z.array(planSchema) }) } } },
    async (request) => ({ items: await planService.list(request.query.status) }),
  );

  app.get('/:id', { preHandler: requireAuth, schema: { params: idParams, response: { 200: planSchema } } }, async (request) => planService.get(request.params.id));

  app.post(
    '/',
    { preHandler: requirePermission('plan:write'), schema: { body: planInput, response: { 201: planSchema } } },
    async (request, reply) => reply.status(201).send(await planService.create(getAuth(request), { ...request.body, paidWeeks: request.body.paidWeeks ?? request.body.durationMonths * 4 })),
  );

  // A change of price, fee or duration carries { confirm: true, reason }; other edits (notes, flags) need not.
  app.patch(
    '/:id',
    {
      preHandler: requirePermission('plan:write'),
      schema: {
        params: idParams,
        body: planInput.partial().extend({ confirm: z.literal(true).optional(), reason: z.string().trim().min(3).max(500).optional() }).refine((b) => Object.keys(b).some((k) => k !== 'confirm' && k !== 'reason'), 'Nothing to update'),
        response: { 200: planSchema },
      },
    },
    async (request) => {
      const { confirm, reason, ...changes } = request.body;
      return planService.update(getAuth(request), request.params.id, changes, { ...(confirm ? { confirm } : {}), ...(reason ? { reason } : {}) });
    },
  );

  app.post(
    '/:id/archive',
    { preHandler: requirePermission('plan:write'), schema: { params: idParams, body: confirmedChangeSchema, response: { 200: planSchema } } },
    async (request) => planService.setStatus(getAuth(request), request.params.id, 'INACTIVE', request.body),
  );

  app.delete(
    '/:id',
    { preHandler: requirePermission('plan:write'), schema: { params: idParams, body: confirmedChangeSchema, response: { 204: z.null() } } },
    async (request, reply) => {
      await planService.remove(getAuth(request), request.params.id, request.body);
      return reply.status(204).send(null);
    },
  );

  app.post(
    '/:id/activate',
    { preHandler: requirePermission('plan:write'), schema: { params: idParams, body: confirmedChangeSchema, response: { 200: planSchema } } },
    async (request) => planService.setStatus(getAuth(request), request.params.id, 'ACTIVE', request.body),
  );
};
