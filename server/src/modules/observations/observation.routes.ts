import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import { uuid } from '../scheduling/scheduling.schemas.js';
import type { ObservationService } from './observation.service.js';

const recordStatus = z.enum(['ACTIVE', 'INACTIVE']);
const status = z.enum(['SUBMITTED', 'CONFIRMED', 'RETURNED', 'REJECTED']);
const dimensionSchema = z.object({ id: uuid, name: z.string(), sequence: z.number().int(), status: recordStatus });
const pointSchema = z.object({ id: uuid, text: z.string(), sequence: z.number().int(), status: recordStatus });
const observationSchema = z.object({
  id: uuid, status,
  child: z.object({ id: uuid, code: z.string(), name: z.string() }),
  batch: z.object({ id: uuid, name: z.string(), centerName: z.string(), programName: z.string() }),
  coach: z.object({ id: uuid, name: z.string() }),
  assessedOn: z.string(), keyObservations: z.array(z.string()), coachNotes: z.string().nullable(),
  scores: z.array(z.object({ dimensionId: uuid, dimensionName: z.string(), score: z.number().int() })),
  submittedAt: z.date(), reviewedAt: z.date().nullable(), reviewedByName: z.string().nullable(), reviewNote: z.string().nullable(),
});
const activeOnly = z.object({ activeOnly: z.enum(['true', 'false']).optional() });

/** /api/v1 development dimensions, observation lines and observations (LLD 2.10, PROG-04). */
export const observationRoutes: FastifyPluginAsyncZod<{ observationService: ObservationService }> = async (app, { observationService }) => {
  app.get('/development-dimensions', { preHandler: requirePermission('progress:read'), schema: { querystring: activeOnly, response: { 200: z.object({ items: z.array(dimensionSchema) }) } } },
    async (request) => ({ items: await observationService.listDimensions(request.query.activeOnly === 'true') }));
  app.post('/development-dimensions', { preHandler: requirePermission('catalog:write'), schema: { body: z.object({ name: z.string().trim().min(2).max(60) }), response: { 201: z.object({ id: uuid }) } } },
    async (request, reply) => reply.status(201).send({ id: await observationService.createDimension(getAuth(request), request.body.name) }));
  app.patch('/development-dimensions/:id', {
    preHandler: requirePermission('catalog:write'),
    schema: { params: z.object({ id: uuid }), body: z.object({ name: z.string().trim().min(2).max(60).optional(), sequence: z.number().int().min(1).max(99).optional(), status: recordStatus.optional() }), response: { 204: z.null() } },
  }, async (request, reply) => {
    await observationService.updateDimension(getAuth(request), request.params.id, request.body);
    return reply.status(204).send(null);
  });

  app.get('/observation-points', { preHandler: requirePermission('progress:read'), schema: { querystring: activeOnly, response: { 200: z.object({ items: z.array(pointSchema) }) } } },
    async (request) => ({ items: await observationService.listPoints(request.query.activeOnly === 'true') }));
  app.post('/observation-points', { preHandler: requirePermission('catalog:write'), schema: { body: z.object({ text: z.string().trim().min(3).max(120) }), response: { 201: z.object({ id: uuid }) } } },
    async (request, reply) => reply.status(201).send({ id: await observationService.createPoint(getAuth(request), request.body.text) }));
  app.patch('/observation-points/:id', {
    preHandler: requirePermission('catalog:write'),
    schema: { params: z.object({ id: uuid }), body: z.object({ text: z.string().trim().min(3).max(120).optional(), sequence: z.number().int().min(1).max(99).optional(), status: recordStatus.optional() }), response: { 204: z.null() } },
  }, async (request, reply) => {
    await observationService.updatePoint(getAuth(request), request.params.id, request.body);
    return reply.status(204).send(null);
  });

  app.get('/children/:id/development-profile', {
    preHandler: requirePermission('progress:read'),
    schema: { params: z.object({ id: uuid }), response: { 200: z.object({ child: z.object({ id: uuid, code: z.string(), name: z.string() }), latest: observationSchema.nullable(), previous: observationSchema.nullable() }) } },
  }, async (request) => observationService.profile(getAuth(request), request.params.id));

  app.get('/observations', {
    preHandler: requirePermission('progress:read'),
    schema: { querystring: z.object({ status: status.optional(), childId: uuid.optional() }), response: { 200: z.object({ items: z.array(observationSchema) }) } },
  }, async (request) => ({ items: await observationService.list(getAuth(request), request.query) }));

  app.post('/observations', {
    preHandler: requirePermission('evaluation:write'),
    schema: {
      body: z.object({
        childId: uuid, batchId: uuid,
        scores: z.array(z.object({ dimensionId: uuid, score: z.number().int().min(0).max(100) })).min(1).max(30),
        keyObservations: z.array(z.string().trim().max(120)).max(20).optional(), coachNotes: z.string().trim().max(1000).optional(),
      }),
      response: { 201: z.object({ id: uuid }) },
    },
  }, async (request, reply) => reply.status(201).send({ id: await observationService.submit(getAuth(request), request.body) }));

  app.post('/observations/:id/decide', {
    preHandler: requirePermission('evaluation:confirm'),
    schema: { params: z.object({ id: uuid }), body: z.object({ decision: z.enum(['CONFIRM', 'RETURN', 'REJECT']), note: z.string().trim().max(500).optional() }), response: { 200: z.object({ status: z.enum(['CONFIRMED', 'RETURNED', 'REJECTED']) }) } },
  }, async (request) => observationService.decide(getAuth(request), request.params.id, request.body));
};
