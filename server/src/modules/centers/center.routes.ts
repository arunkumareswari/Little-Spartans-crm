import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { confirmedChangeSchema, pageSchema, paginationQuerySchema } from '../../core/pagination.js';
import { getAuth, requireAuth, requirePermission } from '../../plugins/auth.js';
import type { CenterService } from './center.service.js';

const indianPhone = z.string().trim().regex(/^\+?[0-9 -]{10,15}$/, 'Enter a valid phone number');

const programType = z.enum(['AFTER_SCHOOL', 'SCHOOL']);

const centerInput = z.object({
  name: z.string().trim().min(2).max(120),
  // The Academy Locations form leaves the address optional.
  address: z.string().trim().max(500),
  code: z.string().trim().max(20).nullable().optional(),
  state: z.string().trim().max(80).nullable().optional(),
  pinCode: z.string().trim().regex(/^[0-9]{6}$/, 'Enter a 6 digit PIN code').nullable().optional(),
  operatingDays: z.string().trim().max(60).nullable().optional(),
  operatingHours: z.string().trim().max(60).nullable().optional(),
  capacity: z.number().int().min(1).max(100_000).nullable().optional(),
  programTypes: z.array(programType).min(1, 'Pick at least one program type').max(2).optional(),
  city: z.string().trim().max(80).nullable().optional(),
  courts: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  geoLat: z.number().min(-90).max(90).nullable().optional(),
  geoLng: z.number().min(-180).max(180).nullable().optional(),
  venueType: z.enum(['INDOOR', 'OUTDOOR', 'MIXED']).optional(),
  spaceDetails: z.string().trim().max(1000).nullable().optional(),
  venueManagerName: z.string().trim().max(120).nullable().optional(),
  venueManagerPhone: indianPhone.nullable().optional(),
  // No `status` here: a centre is opened and closed only through /deactivate and /activate.
});

const centerSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  address: z.string(),
  code: z.string().nullable(),
  state: z.string().nullable(),
  pinCode: z.string().nullable(),
  operatingDays: z.string().nullable(),
  operatingHours: z.string().nullable(),
  capacity: z.number().int().nullable(),
  programTypes: z.array(programType),
  city: z.string().nullable(),
  courts: z.array(z.string()),
  geoLat: z.number().nullable(),
  geoLng: z.number().nullable(),
  venueType: z.enum(['INDOOR', 'OUTDOOR', 'MIXED']),
  spaceDetails: z.string().nullable(),
  venueManagerName: z.string().nullable(),
  venueManagerPhone: z.string().nullable(),
  status: z.enum(['ACTIVE', 'INACTIVE']),
  createdAt: z.date(),
  updatedAt: z.date(),
});

const listQuery = paginationQuerySchema.extend({
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  search: z.string().trim().max(100).optional(),
});

const idParams = z.object({ id: z.string().uuid() });

/** /api/v1/centers (LLD 2.5). Reads: any signed-in user. Writes: `master:write` (admin). */
export const centerRoutes: FastifyPluginAsyncZod<{ centerService: CenterService }> = async (app, { centerService }) => {
  app.get('/', { preHandler: requireAuth, schema: { querystring: listQuery, response: { 200: pageSchema(centerSchema) } } },
    async (request) => centerService.list(request.query));

  app.get('/:id', { preHandler: requireAuth, schema: { params: idParams, response: { 200: centerSchema } } },
    async (request) => centerService.get(request.params.id));

  app.post(
    '/',
    { preHandler: requirePermission('master:write'), schema: { body: centerInput, response: { 201: centerSchema } } },
    async (request, reply) => reply.status(201).send(await centerService.create(getAuth(request), request.body)),
  );

  app.patch(
    '/:id',
    {
      preHandler: requirePermission('master:write'),
      schema: { params: idParams, body: centerInput.partial().refine((b) => Object.keys(b).length > 0, 'Nothing to update'), response: { 200: centerSchema } },
    },
    async (request) => centerService.update(getAuth(request), request.params.id, request.body),
  );

  app.post(
    '/:id/deactivate',
    { preHandler: requirePermission('master:write'), schema: { params: idParams, body: confirmedChangeSchema, response: { 200: centerSchema } } },
    async (request) => centerService.deactivate(getAuth(request), request.params.id, request.body),
  );

  app.post(
    '/:id/activate',
    { preHandler: requirePermission('master:write'), schema: { params: idParams, body: confirmedChangeSchema, response: { 200: centerSchema } } },
    async (request) => centerService.activate(getAuth(request), request.params.id, request.body),
  );

  app.delete(
    '/:id',
    { preHandler: requirePermission('master:write'), schema: { params: idParams, body: confirmedChangeSchema, response: { 204: z.null() } } },
    async (request, reply) => {
      await centerService.remove(getAuth(request), request.params.id, request.body);
      return reply.status(204).send(null);
    },
  );
};
