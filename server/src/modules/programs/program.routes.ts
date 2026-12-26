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
  sessionsPerWeek: z.number().int().min(1).max(7).optional(),
  planIds: z.array(z.string().uuid()).max(50).optional(),
  descriptionMd: z.string().max(10_000).nullable().optional(),
  philosophyMd: z.string().max(10_000).nullable().optional(),
  structureMd: z.string().max(10_000).nullable().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  category: z.string().trim().max(60).nullable().optional(),
  skillLevel: z.string().trim().max(40).nullable().optional(),
  programType: z.string().trim().max(60).nullable().optional(),
  durationLabel: z.string().trim().max(60).nullable().optional(),
  ageLabel: z.string().trim().max(60).nullable().optional(),
  highlights: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
  objectives: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
  /** A data: URL, about 2 MB of image at most. */
  coverImage: z.string().max(2_900_000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'Upload a PNG, JPG or WEBP image').nullable().optional(),
  centerIds: z.array(z.string().uuid()).max(50).optional(),
});

/** Program writes may carry a cover image, so they are allowed a bigger body than the rest of the API. */
const IMAGE_BODY_LIMIT = 3_145_728;

const programSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  family: z.enum(FAMILIES),
  minAgeMonths: z.number().int(),
  maxAgeMonths: z.number().int(),
  defaultSessionsTotal: z.number().int(),
  termWeeks: z.number().int(),
  sessionsPerWeek: z.number().int(),
  planIds: z.array(z.string().uuid()),
  descriptionMd: z.string().nullable(),
  philosophyMd: z.string().nullable(),
  structureMd: z.string().nullable(),
  category: z.string().nullable(),
  skillLevel: z.string().nullable(),
  programType: z.string().nullable(),
  durationLabel: z.string().nullable(),
  ageLabel: z.string().nullable(),
  highlights: z.array(z.string()),
  objectives: z.array(z.string()),
  coverImage: z.string().nullable(),
  centerIds: z.array(z.string().uuid()),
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
    { preHandler: requirePermission('master:write'), bodyLimit: IMAGE_BODY_LIMIT, schema: { body: programInput, response: { 201: programSchema } } },
    async (request, reply) => reply.status(201).send(await programService.create(getAuth(request), request.body)),
  );

  app.patch(
    '/:id',
    {
      preHandler: requirePermission('master:write'),
      bodyLimit: IMAGE_BODY_LIMIT,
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
