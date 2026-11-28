import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { confirmedChangeSchema, pageSchema, paginationQuerySchema } from '../../core/pagination.js';
import { getAuth, requireAuth, requirePermission } from '../../plugins/auth.js';
import type { ProgramService } from './program.service.js';

const FAMILIES = ['MULTI_SPORTS', 'GYMNASTICS', 'YOGA', 'JUDO'] as const;
const months = z.number().int().min(0).max(240);

const programInput = z.object({
  name: z.string().trim().min(2).max(120),
  family: z.enum(FAMILIES),
  minAgeMonths: months,
  maxAgeMonths: months,
  defaultSessionsTotal: z.number().int().min(1).max(200).optional(),
  termWeeks: z.number().int().min(1).max(104).optional(),
  descriptionMd: z.string().max(10_000).nullable().optional(),
  philosophyMd: z.string().max(10_000).nullable().optional(),
  structureMd: z.string().max(10_000).nullable().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

const programSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  family: z.enum(FAMILIES),
  minAgeMonths: z.number().int(),
  maxAgeMonths: z.number().int(),
  defaultSessionsTotal: z.number().int(),
  termWeeks: z.number().int(),
  descriptionMd: z.string().nullable(),
  philosophyMd: z.string().nullable(),
  structureMd: z.string().nullable(),
  status: z.enum(['ACTIVE', 'INACTIVE']),
  createdAt: z.date(),
  updatedAt: z.date(),
});

const listQuery = paginationQuerySchema.extend({
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  family: z.enum(FAMILIES).optional(),
  ageMonths: z.coerce.number().int().min(0).max(240).optional(),
});

const idParams = z.object({ id: z.string().uuid() });

/** /api/v1/programs (LLD 2.5). Reads: any signed-in user. Writes: `master:write` (admin). */
export const programRoutes: FastifyPluginAsyncZod<{ programService: ProgramService }> = async (app, { programService }) => {
  app.get('/', { preHandler: requireAuth, schema: { querystring: listQuery, response: { 200: pageSchema(programSchema) } } },
    async (request) => programService.list(request.query));

  app.get('/:id', { preHandler: requireAuth, schema: { params: idParams, response: { 200: programSchema } } },
    async (request) => programService.get(request.params.id));

  app.post(
    '/',
    { preHandler: requirePermission('master:write'), schema: { body: programInput, response: { 201: programSchema } } },
    async (request, reply) => reply.status(201).send(await programService.create(getAuth(request), request.body)),
  );

  app.patch(
    '/:id',
    {
      preHandler: requirePermission('master:write'),
      schema: { params: idParams, body: programInput.partial().refine((b) => Object.keys(b).length > 0, 'Nothing to update'), response: { 200: programSchema } },
    },
    async (request) => programService.update(getAuth(request), request.params.id, request.body),
  );

  app.delete(
    '/:id',
    { preHandler: requirePermission('master:write'), schema: { params: idParams, body: confirmedChangeSchema, response: { 204: z.null() } } },
    async (request, reply) => {
      await programService.remove(getAuth(request), request.params.id, request.body);
      return reply.status(204).send(null);
    },
  );
};
