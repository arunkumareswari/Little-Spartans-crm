import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import { uuid } from '../scheduling/scheduling.schemas.js';
import type { AchievementService } from './achievement.service.js';

const recordStatus = z.enum(['ACTIVE', 'INACTIVE']);
const short = z.string().trim().max(200);
const badgeSchema = z.object({
  id: uuid, programId: uuid, programName: z.string(), name: z.string(), category: z.string(), description: z.string().nullable(), rubricCriteria: z.string().nullable(), ageGroup: z.string().nullable(),
  iconType: z.string(), color: z.string().nullable(), demonstrates: z.array(z.string()), sequence: z.number().int(), status: recordStatus,
});
const milestoneSchema = z.object({
  id: uuid, programId: uuid.nullable(), programName: z.string().nullable(), title: z.string(), category: z.string(), description: z.string().nullable(), ageGroup: z.string().nullable(), iconType: z.string(), status: recordStatus,
});
const achievementSchema = z.object({
  id: uuid, kind: z.enum(['BADGE', 'MILESTONE']), status: z.enum(['SUBMITTED', 'CONFIRMED', 'RETURNED', 'REJECTED']),
  child: z.object({ id: uuid, code: z.string(), name: z.string() }),
  batch: z.object({ id: uuid, name: z.string(), centerName: z.string(), programName: z.string() }),
  coach: z.object({ id: uuid, name: z.string() }),
  item: z.object({ id: uuid, name: z.string(), category: z.string(), iconType: z.string() }),
  sessionDate: z.string(), evidenceNotes: z.string().nullable(), demonstrated: z.array(z.string()), submittedAt: z.date(), reviewedAt: z.date().nullable(), reviewedByName: z.string().nullable(), reviewNote: z.string().nullable(),
});
const confirmation = z.object({ coachName: z.string(), verifiedByName: z.string().nullable(), demonstrated: z.array(z.string()) }).nullable();
const pathwaySchema = z.object({
  child: z.object({ id: uuid, code: z.string(), name: z.string() }),
  badges: z.array(badgeSchema.extend({ state: z.enum(['LOCKED', 'IN_PROGRESS', 'READY_FOR_ASSESSMENT', 'COMPLETED']), progressPct: z.number().int(), completedAt: z.date().nullable(), confirmation })),
  milestones: z.array(milestoneSchema.extend({ achieved: z.boolean(), pending: z.boolean(), achievedAt: z.date().nullable(), confirmation })),
  overallPct: z.number().int().nullable(),
});
const active = z.object({ programId: uuid.optional(), activeOnly: z.enum(['true', 'false']).optional() });

/** /api/v1 badges, milestones and achievements (LLD 2.10, PROG-02, PROG-03). */
export const achievementRoutes: FastifyPluginAsyncZod<{ achievementService: AchievementService }> = async (app, { achievementService }) => {
  app.get('/badges', { preHandler: requirePermission('progress:read'), schema: { querystring: active, response: { 200: z.object({ items: z.array(badgeSchema) }) } } },
    async (request) => ({ items: await achievementService.listBadges({ programId: request.query.programId, activeOnly: request.query.activeOnly === 'true' }) }));

  app.post('/badges', {
    preHandler: requirePermission('catalog:write'),
    schema: {
      body: z.object({ programId: uuid, name: z.string().trim().min(2).max(80), category: z.string().trim().min(2).max(60), description: short.optional(), rubricCriteria: short.optional(), ageGroup: z.string().trim().max(40).optional(), iconType: z.string().trim().max(30).optional(), color: z.string().trim().max(20).optional(), demonstrates: z.array(short).max(12).optional() }),
      response: { 201: z.object({ id: uuid }) },
    },
  }, async (request, reply) => reply.status(201).send({ id: await achievementService.createBadge(getAuth(request), request.body as never) }));

  app.patch('/badges/:id', {
    preHandler: requirePermission('catalog:write'),
    schema: {
      params: z.object({ id: uuid }),
      body: z.object({ name: z.string().trim().min(2).max(80).optional(), category: z.string().trim().min(2).max(60).optional(), description: short.nullable().optional(), rubricCriteria: short.nullable().optional(), ageGroup: z.string().trim().max(40).nullable().optional(), iconType: z.string().trim().max(30).optional(), color: z.string().trim().max(20).nullable().optional(), demonstrates: z.array(short).max(12).optional(), sequence: z.number().int().min(0).max(999).optional(), status: recordStatus.optional() }),
      response: { 204: z.null() },
    },
  }, async (request, reply) => {
    await achievementService.updateBadge(getAuth(request), request.params.id, request.body as never);
    return reply.status(204).send(null);
  });

  app.get('/milestones', { preHandler: requirePermission('progress:read'), schema: { querystring: active, response: { 200: z.object({ items: z.array(milestoneSchema) }) } } },
    async (request) => ({ items: await achievementService.listMilestones({ programId: request.query.programId, activeOnly: request.query.activeOnly === 'true' }) }));

  app.post('/milestones', {
    preHandler: requirePermission('catalog:write'),
    schema: {
      body: z.object({ programId: uuid.nullable(), title: z.string().trim().min(2).max(100), category: z.string().trim().min(2).max(60), description: short.optional(), ageGroup: z.string().trim().max(40).optional(), iconType: z.string().trim().max(30).optional() }),
      response: { 201: z.object({ id: uuid }) },
    },
  }, async (request, reply) => reply.status(201).send({ id: await achievementService.createMilestone(getAuth(request), request.body as never) }));

  app.patch('/milestones/:id', {
    preHandler: requirePermission('catalog:write'),
    schema: {
      params: z.object({ id: uuid }),
      body: z.object({ title: z.string().trim().min(2).max(100).optional(), category: z.string().trim().min(2).max(60).optional(), description: short.nullable().optional(), ageGroup: z.string().trim().max(40).nullable().optional(), iconType: z.string().trim().max(30).optional(), status: recordStatus.optional() }),
      response: { 204: z.null() },
    },
  }, async (request, reply) => {
    await achievementService.updateMilestone(getAuth(request), request.params.id, request.body as never);
    return reply.status(204).send(null);
  });

  app.get('/children/:id/achievements', { preHandler: requirePermission('progress:read'), schema: { params: z.object({ id: uuid }), response: { 200: pathwaySchema } } },
    async (request) => achievementService.pathway(getAuth(request), request.params.id));

  app.put('/children/:id/badge-progress', {
    preHandler: requirePermission('evaluation:write'),
    schema: { params: z.object({ id: uuid }), body: z.object({ batchId: uuid, badgeId: uuid, progressPct: z.number().int().min(0).max(100) }), response: { 204: z.null() } },
  }, async (request, reply) => {
    await achievementService.setProgress(getAuth(request), { childId: request.params.id, ...request.body });
    return reply.status(204).send(null);
  });

  app.get('/achievements', {
    preHandler: requirePermission('progress:read'),
    schema: { querystring: z.object({ status: z.enum(['SUBMITTED', 'CONFIRMED', 'RETURNED', 'REJECTED']).optional(), childId: uuid.optional(), kind: z.enum(['BADGE', 'MILESTONE']).optional() }), response: { 200: z.object({ items: z.array(achievementSchema) }) } },
  }, async (request) => ({ items: await achievementService.list(getAuth(request), request.query) }));

  app.post('/achievements', {
    preHandler: requirePermission('evaluation:write'),
    schema: {
      body: z.object({ kind: z.enum(['BADGE', 'MILESTONE']), childId: uuid, batchId: uuid, itemId: uuid, sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), evidenceNotes: z.string().trim().max(1000).optional(), demonstrated: z.array(short).max(12).optional() }),
      response: { 201: z.object({ id: uuid }) },
    },
  }, async (request, reply) => reply.status(201).send({ id: await achievementService.submit(getAuth(request), request.body) }));

  app.post('/achievements/:id/decide', {
    preHandler: requirePermission('evaluation:confirm'),
    schema: {
      params: z.object({ id: uuid }),
      body: z.object({ decision: z.enum(['CONFIRM', 'RETURN', 'REJECT']), note: z.string().trim().max(500).optional() }),
      response: { 200: z.object({ status: z.enum(['CONFIRMED', 'RETURNED', 'REJECTED']) }) },
    },
  }, async (request) => achievementService.decide(getAuth(request), request.params.id, request.body));
};
