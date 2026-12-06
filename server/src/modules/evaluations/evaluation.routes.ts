import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import { uuid } from '../scheduling/scheduling.schemas.js';
import type { EvaluationService } from './evaluation.service.js';

const period = z.string().regex(/^\d{4}-Q[1-4]$/, 'Use a quarter such as 2026-Q4');
const status = z.enum(['DRAFT', 'SUBMITTED', 'CONFIRMED', 'RETURNED']);
const rating = z.number().int().min(1).max(5);

const skillSchema = z.object({ id: uuid, name: z.string(), description: z.string().nullable(), sequence: z.number().int(), status: z.enum(['ACTIVE', 'INACTIVE']) });
const evaluationSchema = z.object({
  id: uuid, period: z.string(), status, version: z.number().int(),
  child: z.object({ id: uuid, code: z.string(), name: z.string() }),
  batch: z.object({ id: uuid, name: z.string(), centerName: z.string(), programName: z.string() }),
  coach: z.object({ id: uuid, name: z.string() }),
  strengths: z.string().nullable(), improvementAreas: z.string().nullable(), nextSessionFocus: z.string().nullable(), coachObservation: z.string().nullable(),
  overall: z.number().nullable(), submittedAt: z.date().nullable(), reviewedAt: z.date().nullable(), reviewNote: z.string().nullable(), reviewedByName: z.string().nullable(), updatedAt: z.date(),
  scores: z.array(z.object({ skillId: uuid, skillName: z.string(), coachRating: z.number().nullable(), finalRating: z.number().nullable(), notes: z.string().nullable() })),
});
const text = z.string().trim().max(1000).optional();

/** /api/v1/evaluation-skills and /api/v1/evaluations (LLD 2.10, PROG-01, PROG-02). */
export const evaluationRoutes: FastifyPluginAsyncZod<{ evaluationService: EvaluationService }> = async (app, { evaluationService }) => {
  app.get(
    '/evaluation-skills',
    { preHandler: requirePermission('progress:read'), schema: { querystring: z.object({ activeOnly: z.enum(['true', 'false']).optional() }), response: { 200: z.object({ items: z.array(skillSchema) }) } } },
    async (request) => ({ items: await evaluationService.listSkills(request.query.activeOnly === 'true') }),
  );

  app.post(
    '/evaluation-skills',
    { preHandler: requirePermission('evaluation_skill:write'), schema: { body: z.object({ name: z.string().trim().min(2).max(60), description: z.string().trim().max(200).optional() }), response: { 201: z.object({ id: uuid }) } } },
    async (request, reply) => reply.status(201).send({ id: await evaluationService.createSkill(getAuth(request), request.body) }),
  );

  app.patch(
    '/evaluation-skills/:id',
    {
      preHandler: requirePermission('evaluation_skill:write'),
      schema: {
        params: z.object({ id: uuid }),
        body: z.object({ name: z.string().trim().min(2).max(60).optional(), description: z.string().trim().max(200).nullable().optional(), sequence: z.number().int().min(1).max(99).optional(), status: z.enum(['ACTIVE', 'INACTIVE']).optional() }),
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      await evaluationService.updateSkill(getAuth(request), request.params.id, request.body);
      return reply.status(204).send(null);
    },
  );

  app.get(
    '/evaluations',
    {
      preHandler: requirePermission('progress:read'),
      schema: { querystring: z.object({ period: period.optional(), batchId: uuid.optional(), childId: uuid.optional(), coachId: uuid.optional(), status: status.optional() }), response: { 200: z.object({ items: z.array(evaluationSchema) }) } },
    },
    async (request) => ({ items: await evaluationService.list(getAuth(request), request.query) }),
  );

  app.get('/evaluations/pending', { preHandler: requirePermission('evaluation:confirm'), schema: { response: { 200: z.object({ items: z.array(evaluationSchema) }) } } }, async () => ({ items: await evaluationService.pending() }));

  app.get(
    '/evaluations/my-performance',
    {
      preHandler: requirePermission('evaluation:write'),
      schema: {
        querystring: z.object({ period: period.optional() }),
        response: { 200: z.object({ period: z.string(), children: z.number(), submitted: z.number(), confirmed: z.number(), returned: z.number(), submissionPct: z.number().nullable(), averageOverall: z.number().nullable() }) },
      },
    },
    async (request) => evaluationService.myPerformance(getAuth(request), request.query.period),
  );

  app.get(
    '/evaluations/:id',
    { preHandler: requirePermission('progress:read'), schema: { params: z.object({ id: uuid }), response: { 200: evaluationSchema } } },
    async (request) => evaluationService.one(getAuth(request), request.params.id),
  );

  app.put(
    '/evaluations',
    {
      preHandler: requirePermission('evaluation:write'),
      schema: {
        body: z.object({
          childId: uuid, batchId: uuid, period,
          scores: z.array(z.object({ skillId: uuid, rating: rating.optional(), notes: text })).max(30),
          strengths: text, improvementAreas: text, nextSessionFocus: text, coachObservation: text,
          submit: z.boolean().default(false),
        }),
        response: { 200: z.object({ id: uuid, status }) },
      },
    },
    async (request) => evaluationService.save(getAuth(request), request.body),
  );

  app.post(
    '/evaluations/:id/decide',
    {
      preHandler: requirePermission('evaluation:confirm'),
      schema: {
        params: z.object({ id: uuid }),
        body: z.object({ decision: z.enum(['CONFIRM', 'RETURN']), note: z.string().trim().max(500).optional(), ratings: z.array(z.object({ skillId: uuid, rating })).max(30).optional() }),
        response: { 200: z.object({ status: z.enum(['CONFIRMED', 'RETURNED']), overall: z.number().nullable() }) },
      },
    },
    async (request) => evaluationService.decide(getAuth(request), request.params.id, request.body),
  );
};
