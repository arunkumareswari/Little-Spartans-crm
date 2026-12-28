import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { confirmedChangeSchema, pageSchema, paginationQuerySchema } from '../../core/pagination.js';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import type { PaymentService } from './payment.service.js';

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM');
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const method = z.enum(['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE']);

// A 5 MB file is about 6.7 MB as base64.
const proofDataUrl = z.string().min(30).max(7_200_000);
const PROOF_BODY_LIMIT = 8 * 1024 * 1024;

const paymentInput = z.object({
  childId: z.string().uuid(),
  programId: z.string().uuid().nullable().default(null),
  planId: z.string().uuid().nullable().default(null),
  offerId: z.string().uuid().nullable().default(null),
  periodFrom: month,
  periodTo: month,
  amountInr: z.number().int().min(1).max(10_000_000),
  discountInr: z.number().int().min(0).max(10_000_000).default(0),
  registrationFeeInr: z.number().int().min(0).max(1_000_000).default(0),
  method,
  reference: z.string().trim().max(80).nullable().default(null),
  paidOn: day,
  notes: z.string().trim().max(500).nullable().default(null),
  proof: proofDataUrl.optional(),
});

// Only the fields sent are changed; no defaults here, so a missing field is never read as "clear it".
const paymentEdit = z.object({
  childId: z.string().uuid().optional(),
  programId: z.string().uuid().nullable().optional(),
  planId: z.string().uuid().nullable().optional(),
  offerId: z.string().uuid().nullable().optional(),
  periodFrom: month.optional(),
  periodTo: month.optional(),
  amountInr: z.number().int().min(1).max(10_000_000).optional(),
  discountInr: z.number().int().min(0).max(10_000_000).optional(),
  registrationFeeInr: z.number().int().min(0).max(1_000_000).optional(),
  method: method.optional(),
  reference: z.string().trim().max(80).nullable().optional(),
  paidOn: day.optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  proof: proofDataUrl.optional(),
});

const followUpKid = z.object({
  childId: z.string().uuid(), code: z.string(), name: z.string(), programId: z.string().uuid(), programName: z.string(),
  estMonthlyInr: z.number().int(), paidUntil: day.nullable(), daysOverdue: z.number().int(),
});

const planRenewal = z.object({
  enrolmentId: z.string().uuid(), childId: z.string().uuid(), code: z.string(), name: z.string(), programName: z.string(),
  planName: z.string().nullable(), planPriceInr: z.number().int().nullable(), endDate: day, ended: z.boolean(),
});

const paymentSchema = z.object({
  id: z.string().uuid(), receiptNo: z.string(), childId: z.string().uuid(), childCode: z.string(), childName: z.string(),
  parentName: z.string().nullable(), parentPhone: z.string().nullable(), company: z.enum(['VADR', 'ACTIVE_KIDS']).nullable(), invoiceNo: z.string().nullable(), centerName: z.string().nullable(), registrationFeeInr: z.number(),
  programId: z.string().nullable(), programName: z.string().nullable(), planId: z.string().nullable(), planName: z.string().nullable(),
  offerId: z.string().nullable(), offerName: z.string().nullable(), periodFrom: month, periodTo: month, amountInr: z.number(), discountInr: z.number(),
  method, reference: z.string().nullable(), paidOn: day, notes: z.string().nullable(), hasProof: z.boolean(), status: z.enum(['PAID', 'VOID']), voidReason: z.string().nullable(), createdAt: z.date(),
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
            notPaid: z.array(followUpKid), renewals: z.array(followUpKid), planRenewals: z.array(planRenewal), overdue: z.array(followUpKid),
          }),
        },
      },
    },
    async (request) => paymentService.summary(request.query.month),
  );

  app.post(
    '/',
    { preHandler: requirePermission('payment:write'), bodyLimit: PROOF_BODY_LIMIT, schema: { body: paymentInput, response: { 201: paymentSchema } } },
    async (request, reply) => reply.status(201).send(await paymentService.record(getAuth(request), request.body)),
  );

  app.patch(
    '/:id',
    {
      preHandler: requirePermission('payment:write'),
      bodyLimit: PROOF_BODY_LIMIT,
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: paymentEdit,
        response: { 200: paymentSchema },
      },
    },
    async (request) => paymentService.edit(getAuth(request), request.params.id, request.body),
  );

  app.get('/:id/proof', { preHandler: requirePermission('payment:read'), schema: { params: z.object({ id: z.string().uuid() }) } }, async (request, reply) => {
    const { data, contentType } = await paymentService.proof(request.params.id);
    return reply.type(contentType).header('Cache-Control', 'private, no-store').header('Content-Disposition', 'inline').send(data);
  });

  app.post(
    '/:id/void',
    { preHandler: requirePermission('payment:write'), schema: { params: z.object({ id: z.string().uuid() }), body: confirmedChangeSchema, response: { 200: paymentSchema } } },
    async (request) => paymentService.voidPayment(getAuth(request), request.params.id, request.body),
  );
};
