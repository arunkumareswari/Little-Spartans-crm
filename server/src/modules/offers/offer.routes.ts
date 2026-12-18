import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getAuth, requireAuth, requirePermission } from '../../plugins/auth.js';
import type { OfferService } from './offer.service.js';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

const offerInput = z.object({
  name: z.string().trim().min(2).max(80),
  discountType: z.enum(['PERCENT', 'FLAT']),
  discountValue: z.number().int().min(1).max(1_000_000),
  startsOn: isoDate,
  endsOn: isoDate.nullable().default(null),
  allPlans: z.boolean().default(false),
  planIds: z.array(z.string().uuid()).max(50).default([]),
  promoCode: z.string().trim().regex(/^[A-Za-z0-9_-]{3,20}$/, 'Use 3 to 20 letters or numbers').nullable().default(null),
  maxRedemptions: z.number().int().min(1).max(1_000_000).nullable().default(null),
  notes: z.string().trim().max(500).nullable().default(null),
});

const offerSchema = offerInput.extend({
  id: z.string().uuid(),
  status: z.enum(['ACTIVE', 'INACTIVE']),
  state: z.enum(['UPCOMING', 'RUNNING', 'ENDED', 'ARCHIVED']),
  createdAt: z.date(),
  updatedAt: z.date(),
});

const idParams = z.object({ id: z.string().uuid() });
// Stop (archive) and start again: no reason needed; one may still be sent.
const statusBody = z.object({ reason: z.string().trim().max(500).optional() }).optional();

/** /api/v1/offers. Reads: any signed-in user. Writes: `plan:write` (admin). */
export const offerRoutes: FastifyPluginAsyncZod<{ offerService: OfferService }> = async (app, { offerService }) => {
  app.get(
    '/',
    { preHandler: requireAuth, schema: { querystring: z.object({ status: z.enum(['ACTIVE', 'INACTIVE']).optional() }), response: { 200: z.object({ items: z.array(offerSchema) }) } } },
    async (request) => ({ items: await offerService.list(request.query.status) }),
  );

  const counts = { enquiries: z.number().int(), enrolled: z.number().int(), discountInr: z.number().int() };
  app.get(
    '/stats',
    {
      // Enquiry and payment counts: the Admin's view.
      preHandler: requirePermission('payment:read'),
      schema: { response: { 200: z.object({ items: z.array(z.object({ offerId: z.string().uuid(), ...counts, byProgram: z.array(z.object({ programName: z.string(), ...counts })) })) }) } },
    },
    async () => ({ items: await offerService.stats() }),
  );

  app.get('/:id', { preHandler: requireAuth, schema: { params: idParams, response: { 200: offerSchema } } }, async (request) => offerService.get(request.params.id));

  app.post(
    '/',
    { preHandler: requirePermission('plan:write'), schema: { body: offerInput, response: { 201: offerSchema } } },
    async (request, reply) => reply.status(201).send(await offerService.create(getAuth(request), request.body)),
  );

  // Changing the discount carries { confirm: true, reason }; other edits (dates, plans, notes) need not.
  app.patch(
    '/:id',
    {
      preHandler: requirePermission('plan:write'),
      schema: {
        params: idParams,
        body: offerInput.partial().extend({ confirm: z.literal(true).optional(), reason: z.string().trim().min(3).max(500).optional() }).refine((b) => Object.keys(b).some((k) => k !== 'confirm' && k !== 'reason'), 'Nothing to update'),
        response: { 200: offerSchema },
      },
    },
    async (request) => {
      const { confirm, reason, ...changes } = request.body;
      return offerService.update(getAuth(request), request.params.id, changes, { ...(confirm ? { confirm } : {}), ...(reason ? { reason } : {}) });
    },
  );

  app.post(
    '/:id/archive',
    { preHandler: requirePermission('plan:write'), schema: { params: idParams, body: statusBody, response: { 200: offerSchema } } },
    async (request) => offerService.setStatus(getAuth(request), request.params.id, 'INACTIVE', request.body?.reason),
  );

  app.post(
    '/:id/activate',
    { preHandler: requirePermission('plan:write'), schema: { params: idParams, body: statusBody, response: { 200: offerSchema } } },
    async (request) => offerService.setStatus(getAuth(request), request.params.id, 'ACTIVE', request.body?.reason),
  );
};
