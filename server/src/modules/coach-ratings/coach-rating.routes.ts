import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { ForbiddenError } from '../../core/errors.js';
import { getAuth, getClearedAuth, requirePermission } from '../../plugins/auth.js';
import { uuid } from '../scheduling/scheduling.schemas.js';
import type { CoachRatingService } from './coach-rating.service.js';

const period = z.string().regex(/^\d{4}-Q[1-4]$/, 'Use a quarter such as 2026-Q4');
const ratingSchema = z.object({
  id: uuid, period: z.string(), overall: z.number(), note: z.string().nullable(), updatedAt: z.date(), visibleToCoach: z.boolean(),
  coach: z.object({ id: uuid, code: z.string(), name: z.string() }),
});

/** The Admin and Super Coach look at everyone's; a coach at their own (the service narrows it). */
async function requireRatingReader(request: FastifyRequest): Promise<void> {
  if (!getClearedAuth(request).permissions.has('coach_rating:read')) throw new ForbiddenError();
}

/** /api/v1/coach-ratings (LLD 2.9, COACH-03). */
export const coachRatingRoutes: FastifyPluginAsyncZod<{ coachRatingService: CoachRatingService }> = async (app, { coachRatingService }) => {
  app.get(
    '/coach-ratings',
    { preHandler: requireRatingReader, schema: { querystring: z.object({ coachId: uuid.optional(), period: period.optional() }), response: { 200: z.object({ items: z.array(ratingSchema) }) } } },
    async (request) => ({ items: await coachRatingService.list(getAuth(request), request.query) }),
  );

  app.post(
    '/coach-ratings',
    {
      preHandler: requirePermission('coach_rating:write'),
      schema: {
        body: z.object({ coachId: uuid, period, overall: z.number().min(1).max(5), note: z.string().trim().max(500).optional() }),
        response: { 200: z.object({ id: uuid, created: z.boolean() }), 201: z.object({ id: uuid, created: z.boolean() }) },
      },
    },
    async (request, reply) => {
      const result = await coachRatingService.enter(getAuth(request), request.body);
      return reply.status(result.created ? 201 : 200).send(result);
    },
  );
};
