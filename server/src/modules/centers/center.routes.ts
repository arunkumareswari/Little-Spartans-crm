import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { confirmedChangeSchema, pageSchema, paginationQuerySchema } from '../../core/pagination.js';
import { getAuth, requireAuth, requirePermission } from '../../plugins/auth.js';
import type { CenterService } from './center.service.js';

const indianPhone = z.string().trim().regex(/^\+?[0-9 -]{10,15}$/, 'Enter a valid phone number');

const centerInput = z.object({
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().min(5).max(500),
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
