import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { confirmedChangeSchema } from '../../core/pagination.js';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import { SESSION_STATUSES, idParams, isoDate, uuid } from '../scheduling/scheduling.schemas.js';
import type { AssignmentService } from './assignment.service.js';
import { ASSIGNMENT_ROLES } from './assignment.types.js';

const role = z.enum(ASSIGNMENT_ROLES);
const nameRef = z.object({ id: uuid, name: z.string() });

const assignBody = z
  .object({
    coachId: uuid,
    role,
    sessionIds: z.array(uuid).min(1).max(100).optional(),
    batchId: uuid.optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
    weekdays: z.array(z.number().int().min(1).max(7)).max(7).optional(),
  })
  .refine((b) => Boolean(b.sessionIds) !== Boolean(b.batchId && b.from && b.to), 'Send either sessionIds, or batchId with from and to');

const viewSchema = z.object({
  id: uuid,
  role,
  assignedAt: z.date(),
  coach: z.object({ id: uuid, code: z.string(), name: z.string() }),
  session: z.object({
    id: uuid,
    sessionDate: isoDate,
    startAt: z.date(),
    endAt: z.date(),
    status: z.enum(SESSION_STATUSES),
    batch: nameRef,
    center: nameRef,
    program: nameRef,
  }),
});

const rangeQuery = z.object({ from: isoDate, to: isoDate });

const summarySchema = z.object({
  batches: z.array(
    z.object({
      batchId: uuid, name: z.string(), center: z.string(), program: z.string(), sessions: z.number().int(), covered: z.number().int(),
      coaches: z.array(z.object({ coachId: uuid, name: z.string(), sessions: z.number().int() })),
    }),
  ),
  coaches: z.array(
    z.object({
      coachId: uuid, code: z.string(), name: z.string(), sessions: z.number().int(),
      batches: z.array(z.object({ id: uuid, name: z.string(), center: z.string() })),
      next: z.array(z.object({ sessionId: uuid, batchName: z.string(), center: z.string(), startAt: z.date() })),
    }),
  ),
});

/**
 * /api/v1/coach-assignments (LLD 2.5, BR-23). Everyone with `coach_assignment:read` can look
 * (a coach only at their own); the Admin and the Super Coach hold `coach_assignment:write`.
 */
export const assignmentRoutes: FastifyPluginAsyncZod<{ assignmentService: AssignmentService }> = async (app, { assignmentService }) => {
  const read = requirePermission('coach_assignment:read');
  const write = requirePermission('coach_assignment:write');

  app.get(
    '/',
    {
      preHandler: read,
      schema: { querystring: rangeQuery.extend({ centerId: uuid.optional(), batchId: uuid.optional(), coachId: uuid.optional() }), response: { 200: z.object({ items: z.array(viewSchema) }) } },
    },
    async (request) => {
      const auth = getAuth(request);
      return { items: await assignmentService.list(await assignmentService.viewerOf(auth), request.query) };
    },
  );

  const person = z.object({ id: uuid, name: z.string() });
  app.get(
    '/leave-gaps',
    { preHandler: read, schema: { querystring: rangeQuery, response: { 200: z.object({ items: z.array(z.object({ sessionId: uuid, sessionDate: isoDate, coach: person })) }) } } },
    async (request) => ({ items: await assignmentService.leaveGaps(await assignmentService.viewerOf(getAuth(request)), request.query.from, request.query.to) }),
  );
  app.get(
    '/replacements',
    {
      preHandler: read,
      schema: {
        response: {
          200: z.object({
            items: z.array(z.object({
              id: uuid, sessionId: uuid, sessionDate: isoDate, startAt: z.date(), endAt: z.date(), batchName: z.string(), centerName: z.string(),
              originalCoach: person, replacementCoach: person, reason: z.string(), assignedByName: z.string(), assignedAt: z.date(),
              assignmentId: uuid.nullable(), attended: z.boolean(), status: z.enum(['ACTIVE', 'COMPLETED', 'CHANGED']),
            })),
          }),
        },
      },
    },
    async (request) => ({ items: await assignmentService.replacements(await assignmentService.viewerOf(getAuth(request))) }),
  );

  app.get('/summary', { preHandler: read, schema: { querystring: rangeQuery, response: { 200: summarySchema } } }, async (request) => {
    const viewer = await assignmentService.viewerOf(getAuth(request));
    if (!viewer.all) return { batches: [], coaches: [] }; // a coach sees their own list, not the academy overview
    return assignmentService.summary(request.query);
  });

  app.get(
    '/availability',
    {
      preHandler: write,
      schema: {
        querystring: z.object({ sessionId: uuid }),
        response: {
          200: z.object({
            items: z.array(
              z.object({
                coachId: uuid, code: z.string(), name: z.string(), free: z.boolean(), onLeave: z.boolean(), role: role.nullable(),
                busyWith: z.object({ batchName: z.string(), startAt: z.date() }).nullable(),
              }),
            ),
          }),
        },
      },
    },
    async (request) => assignmentService.availability(request.query.sessionId),
  );

  app.post(
    '/',
    { preHandler: write, schema: { body: assignBody, response: { 201: z.object({ created: z.number().int(), alreadyAssigned: z.number().int(), skipped: z.number().int() }) } } },
    async (request, reply) => reply.status(201).send(await assignmentService.assign(getAuth(request), request.body)),
  );

  app.patch(
    '/:id',
    {
      preHandler: write,
      schema: {
        params: idParams,
        body: confirmedChangeSchema.extend({ coachId: uuid.optional(), role: role.optional() }).refine((b) => b.coachId !== undefined || b.role !== undefined, 'Nothing to update'),
        response: { 200: z.object({ ok: z.literal(true) }) },
      },
    },
    async (request) => {
      const { confirm, reason, ...patch } = request.body;
      await assignmentService.change(getAuth(request), request.params.id, patch, { confirm, reason });
      return { ok: true as const };
    },
  );

  app.delete('/:id', { preHandler: write, schema: { params: idParams, body: confirmedChangeSchema, response: { 200: z.object({ ok: z.literal(true) }) } } }, async (request) => {
    await assignmentService.remove(getAuth(request), request.params.id, request.body);
    return { ok: true as const };
  });
};
