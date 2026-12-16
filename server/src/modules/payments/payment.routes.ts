import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { confirmedChangeSchema, pageSchema, paginationQuerySchema } from '../../core/pagination.js';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import type { PaymentService } from './payment.service.js';

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM');
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const method = z.enum(['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE']);

const paymentInput = z.object({
  childId: z.string().uuid(),
  programId: z.string().uuid().nullable().default(null),
  planId: z.string().uuid().nullable().default(null),
  offerId: z.string().uuid().nullable().default(null),
  periodFrom: month,
  periodTo: month,
  amountInr: z.number().int().min(1).max(10_000_000),
  discountInr: z.number().int().min(0).max(10_000_000).default(0),
  method,
  reference: z.string().trim().max(80).nullable().default(null),
  paidOn: day,
  notes: z.string().trim().max(500).nullable().default(null),
});

const followUpKid = z.object({
  childId: z.string().uuid(), code: z.string(), name: z.string(), programId: z.string().uuid(), programName: z.string(),
  estMonthlyInr: z.number().int(), paidUntil: day.nullable(), daysOverdue: z.number().int(),
});

const paymentSchema = z.object({
  id: z.string().uuid(), receiptNo: z.string(), childId: z.string().uuid(), childCode: z.string(), childName: z.string(),
  programId: z.string().nullable(), programName: z.string().nullable(), planId: z.string().nullable(), planName: z.string().nullable(),
  offerId: z.string().nullable(), offerName: z.string().nullable(), periodFrom: month, periodTo: month, amountInr: z.number(), discountInr: z.number(),
  method, reference: z.string().nullable(), paidOn: day, notes: z.string().nullable(), status: z.enum(['PAID', 'VOID']), voidReason: z.string().nullable(), createdAt: z.date(),
});

/** /api/v1/payments. Admin only (`payment:read`, `payment:write`). */
export const paymentRoutes: FastifyPluginAsyncZod<{ paymentService: PaymentService }> = async (app, { paymentService }) => {
  app.get(
    '/',
    {
      preHandler: requirePermission('payment:read'),
      schema: {
        querystring: paginationQuerySchema.extend({ childId: z.string().uuid().optional(), month: month.optional(), method: method.optional(), q: z.string().trim().max(60).optional() }),
        response: { 200: pageSchema(paymentSchema).extend({ collectedInr: z.number().int() }) },
      },
    },
    async (request) => {
      const { page, limit, ...filter } = request.query;
      return { ...(await paymentService.list(filter, page, limit)), page, limit };
    },
  );

  app.get(
    '/summary',
    {
      preHandler: requirePermission('payment:read'),
      schema: {
        querystring: z.object({ month: month.optional() }),
        response: {
          200: z.object({
            month, collectedInr: z.number().int(), count: z.number().int(), previousInr: z.number().int(), todayInr: z.number().int(), todayCount: z.number().int(),
            cashInr: z.number().int(), onlineInr: z.number().int(), enrolledKids: z.number().int(), expectedInr: z.number().int(), outstandingInr: z.number().int(),
            byMethod: z.array(z.object({ method, amountInr: z.number().int(), count: z.number().int() })),
            notPaid: z.array(followUpKid), renewals: z.array(followUpKid), overdue: z.array(followUpKid),
          }),
        },
      },
    },
    async (request) => paymentService.summary(request.query.month),
  );

  app.post(
    '/',
    { preHandler: requirePermission('payment:write'), schema: { body: paymentInput, response: { 201: paymentSchema } } },
    async (request, reply) => reply.status(201).send(await paymentService.record(getAuth(request), request.body)),
  );

  app.post(
    '/:id/void',
    { preHandler: requirePermission('payment:write'), schema: { params: z.object({ id: z.string().uuid() }), body: confirmedChangeSchema, response: { 200: paymentSchema } } },
    async (request) => paymentService.voidPayment(getAuth(request), request.params.id, request.body),
  );
};
