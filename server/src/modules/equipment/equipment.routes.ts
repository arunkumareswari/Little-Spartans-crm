import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ForbiddenError } from '../../core/errors.js';
import { confirmedChangeSchema } from '../../core/pagination.js';
import type { Permission } from '../../core/permissions.js';
import { getAuth, getClearedAuth, requirePermission } from '../../plugins/auth.js';
import { idParams, isoDate, uuid } from '../scheduling/scheduling.schemas.js';
import type { EquipmentService } from './equipment.service.js';
import { REQUEST_STATUSES, REQUEST_TYPES } from './equipment.types.js';
import { idempotencyOf } from '../../plugins/idempotency.js';

const READERS: Permission[] = ['equipment:master', 'equipment_request:create', 'equipment_request:review', 'equipment_request:fulfil'];

/** Anyone who works with equipment (admin, super coach, coach) can look; parents cannot. */
async function requireEquipmentReader(request: FastifyRequest): Promise<void> {
  const auth = getClearedAuth(request);
  if (!READERS.some((p) => auth.permissions.has(p))) throw new ForbiddenError();
}

const itemSchema = z.object({ id: uuid, name: z.string(), category: z.string(), unit: z.string(), status: z.enum(['ACTIVE', 'INACTIVE']) });
const itemInput = z.object({ name: z.string().trim().min(2).max(120), category: z.string().trim().min(2).max(60), unit: z.string().trim().min(1).max(20).default('pcs') });

const qty = z.number().int().min(0).max(100_000);
const quantities = z.object({ qtyGood: qty, qtyNeedsMaintenance: qty, qtyDamaged: qty, qtyMissing: qty });

const stockSchema = quantities.extend({
  center: z.object({ id: uuid, name: z.string() }),
  item: z.object({ id: uuid, name: z.string(), category: z.string(), unit: z.string() }),
  lastVerifiedAt: z.date().nullable(),
  updatedAt: z.date(),
  purchaseDate: z.string().nullable(),
  remarks: z.string().nullable(),
  imageUrl: z.string().nullable(),
  updatedByName: z.string().nullable(),
});

const requestSchema = z.object({
  id: uuid,
  type: z.enum(REQUEST_TYPES),
  qty: z.number().int(),
  approvedQty: z.number().int().nullable(),
  notes: z.string().nullable(),
  status: z.enum(REQUEST_STATUSES),
  reviewNote: z.string().nullable(),
  createdAt: z.date(),
  reviewedAt: z.date().nullable(),
  fulfilledAt: z.date().nullable(),
  item: z.object({ id: uuid, name: z.string(), category: z.string() }),
  center: z.object({ id: uuid, name: z.string() }),
  coach: z.object({ id: uuid, code: z.string(), name: z.string() }),
});

const ok = z.object({ ok: z.literal(true) });

/** /api/v1/equipment-items, /centers/:id/equipment and /equipment-requests (LLD 2.12, BR-23 style split of duties). */
export const equipmentRoutes: FastifyPluginAsyncZod<{ equipmentService: EquipmentService }> = async (app, { equipmentService }) => {
  // ── master list ──
  app.get('/equipment-items', { preHandler: requireEquipmentReader, schema: { querystring: z.object({ status: z.enum(['ACTIVE', 'INACTIVE']).optional() }), response: { 200: z.object({ items: z.array(itemSchema) }) } } },
    async (request) => ({ items: await equipmentService.listItems(request.query.status) }));

  app.post('/equipment-items', { preHandler: requirePermission('equipment:master'), schema: { body: itemInput, response: { 201: itemSchema } } },
    async (request, reply) => reply.status(201).send(await equipmentService.createItem(getAuth(request), request.body)));

  app.patch(
    '/equipment-items/:id',
    {
      preHandler: requirePermission('equipment:master'),
      schema: {
        params: idParams,
        body: itemInput.partial().extend({ status: z.enum(['ACTIVE', 'INACTIVE']).optional() }).refine((b) => Object.keys(b).length > 0, 'Nothing to update'),
        response: { 200: itemSchema },
      },
    },
    async (request) => equipmentService.updateItem(getAuth(request), request.params.id, request.body),
  );

  // ── stock per centre ──
  app.get('/equipment-stock', { preHandler: requireEquipmentReader, schema: { querystring: z.object({ centerId: uuid.optional() }), response: { 200: z.object({ items: z.array(stockSchema) }) } } },
    async (request) => ({ items: await equipmentService.listStock(await equipmentService.viewerOf(getAuth(request)), request.query.centerId) }));

  app.put(
    '/centers/:id/equipment/:itemId',
    {
      preHandler: requirePermission('equipment:master'),
      schema: {
        params: z.object({ id: uuid, itemId: uuid }),
        body: confirmedChangeSchema.extend({
          ...quantities.shape,
          verified: z.boolean().optional(),
          purchaseDate: isoDate.nullish(),
          remarks: z.string().trim().max(500).nullish(),
          imageUrl: z.string().trim().url().max(500).nullish(),
        }),
        response: { 200: ok },
      },
    },
    async (request) => {
      const { confirm, reason, verified, purchaseDate, remarks, imageUrl, ...q } = request.body;
      await equipmentService.adjustStock(getAuth(request), request.params.id, request.params.itemId, q, { confirm, reason, verified }, { purchaseDate, remarks, imageUrl });
      return { ok: true as const };
    },
  );

  app.post(
    '/centers/:id/equipment/check',
    { preHandler: requirePermission('equipment:check'), schema: { params: z.object({ id: uuid }), response: { 200: z.object({ checked: z.number().int() }) } } },
    async (request) => equipmentService.confirmCheck(getAuth(request), request.params.id),
  );

  app.delete(
    '/centers/:id/equipment/:itemId',
    { preHandler: requirePermission('equipment:master'), schema: { params: z.object({ id: uuid, itemId: uuid }), body: confirmedChangeSchema, response: { 200: ok } } },
    async (request) => {
      await equipmentService.removeStock(getAuth(request), request.params.id, request.params.itemId, request.body);
      return { ok: true as const };
    },
  );

  app.get(
    '/equipment-stock/history',
    {
      preHandler: requirePermission('equipment:master'),
      schema: {
        response: {
          200: z.object({
            items: z.array(z.object({
              id: uuid, at: z.date(), action: z.string(), userName: z.string().nullable(), userRole: z.string().nullable(), reason: z.string().nullable(),
              center: z.object({ id: uuid, name: z.string() }), item: z.object({ id: uuid, name: z.string() }),
            })),
          }),
        },
      },
    },
    async () => ({ items: await equipmentService.history() }),
  );

  // ── requests ──
  app.get(
    '/equipment-requests',
    { preHandler: requireEquipmentReader, schema: { querystring: z.object({ centerId: uuid.optional(), status: z.enum(REQUEST_STATUSES).optional() }), response: { 200: z.object({ items: z.array(requestSchema) }) } } },
    async (request) => ({ items: await equipmentService.listRequests(await equipmentService.viewerOf(getAuth(request)), request.query) }),
  );

  app.post(
    '/equipment-requests',
    {
      preHandler: requirePermission('equipment_request:create'),
      schema: {
        body: z.object({ centerId: uuid, itemId: uuid, type: z.enum(REQUEST_TYPES), qty: z.number().int().min(1).max(10_000), notes: z.string().trim().max(500).nullish() }),
        response: { 201: z.object({ id: uuid }) },
      },
    },
    async (request, reply) => reply.status(201).send({ id: await equipmentService.raise(getAuth(request), request.body, idempotencyOf(request)) }),
  );

  app.post(
    '/equipment-requests/:id/review',
    {
      preHandler: requirePermission('equipment_request:review'),
      schema: {
        params: idParams,
        body: z.object({ decision: z.enum(['APPROVE', 'REJECT']), approvedQty: z.number().int().min(1).max(10_000).optional(), note: z.string().trim().max(500).optional() }),
        response: { 200: ok },
      },
    },
    async (request) => {
      await equipmentService.review(getAuth(request), request.params.id, request.body);
      return { ok: true as const };
    },
  );

  app.post('/equipment-requests/:id/fulfil', { preHandler: requirePermission('equipment_request:fulfil'), schema: { params: idParams, response: { 200: ok } } }, async (request) => {
    await equipmentService.fulfil(getAuth(request), request.params.id);
    return { ok: true as const };
  });

  app.post('/equipment-requests/:id/cancel', { preHandler: requirePermission('equipment_request:create'), schema: { params: idParams, response: { 200: ok } } }, async (request) => {
    await equipmentService.cancel(getAuth(request), request.params.id);
    return { ok: true as const };
  });
};
