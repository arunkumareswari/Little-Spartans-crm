import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import { uuid } from '../scheduling/scheduling.schemas.js';
import type { CoachIssueService } from './coach-issue.service.js';
import { COACH_ISSUE_PRIORITIES, COACH_ISSUE_STATUSES, COACH_ISSUE_TYPES } from './coach-issue.types.js';
import { idempotencyOf } from '../../plugins/idempotency.js';

const issueSchema = z.object({
  id: uuid, type: z.enum(COACH_ISSUE_TYPES), priority: z.enum(COACH_ISSUE_PRIORITIES), description: z.string(), status: z.enum(COACH_ISSUE_STATUSES), createdAt: z.date(),
  coach: z.object({ id: uuid, code: z.string(), name: z.string() }),
  center: z.object({ id: uuid, name: z.string() }).nullable(),
  reportedByName: z.string(), resolvedByName: z.string().nullable(), resolvedAt: z.date().nullable(), resolutionNote: z.string().nullable(),
});

/** /api/v1/coach-issues (CI-01..CI-05). */
export const coachIssueRoutes: FastifyPluginAsyncZod<{ coachIssueService: CoachIssueService }> = async (app, { coachIssueService }) => {
  app.get(
    '/coach-issues',
    {
      preHandler: requirePermission('coach_issue:read'),
      schema: { querystring: z.object({ status: z.enum(COACH_ISSUE_STATUSES).optional(), coachId: uuid.optional() }), response: { 200: z.object({ items: z.array(issueSchema) }) } },
    },
    async (request) => ({ items: await coachIssueService.list(request.query) }),
  );

  app.post(
    '/coach-issues',
    {
      preHandler: requirePermission('coach_issue:report'),
      schema: {
        body: z.object({
          coachId: uuid, centerId: uuid.nullish(), type: z.enum(COACH_ISSUE_TYPES), priority: z.enum(COACH_ISSUE_PRIORITIES),
          description: z.string().trim().min(1, 'Describe the issue.').max(1000),
        }),
        response: { 201: z.object({ id: uuid }) },
      },
    },
    async (request, reply) => reply.status(201).send({ id: await coachIssueService.report(getAuth(request), request.body, idempotencyOf(request)) }),
  );

  app.post(
    '/coach-issues/:id/resolve',
    {
      preHandler: requirePermission('coach_issue:resolve'),
      schema: { params: z.object({ id: uuid }), body: z.object({ note: z.string().trim().min(1, 'Say how the issue was resolved.').max(1000) }), response: { 200: z.object({ ok: z.literal(true) }) } },
    },
    async (request) => {
      await coachIssueService.resolve(getAuth(request), request.params.id, request.body.note);
      return { ok: true as const };
    },
  );
};
