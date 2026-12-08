import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { ForbiddenError } from '../../core/errors.js';
import { getAuth, getClearedAuth, requirePermission } from '../../plugins/auth.js';
import { idParams, isoDate, uuid } from '../scheduling/scheduling.schemas.js';
import type { AttendanceService } from './attendance.service.js';
import { APPROVALS, MARKS } from './attendance.types.js';

/** Staff (Admin, Super Coach, coach) read attendance; a parent does not have a screen for it yet. */
async function requireStaffReader(request: FastifyRequest): Promise<void> {
  const auth = getClearedAuth(request);
  if (!auth.permissions.has('attendance:read') || auth.role === 'PARENT') throw new ForbiddenError();
}

/** The overview spans every centre: Admin and Super Coach only. */
async function requireOverviewReader(request: FastifyRequest): Promise<void> {
  await requireStaffReader(request);
  if (getClearedAuth(request).role === 'COACH') throw new ForbiddenError();
}

const mark = z.enum(MARKS);
const centre = z.object({ id: uuid, name: z.string() });
const named = z.object({ id: uuid, name: z.string() });

const rosterSchema = z.object({
  session: z.object({
    id: uuid, sessionDate: isoDate, startAt: z.date(), endAt: z.date(), status: z.string(),
    batch: named, center: centre, program: named,
  }),
  canMark: z.boolean(),
  lockedReason: z.string().nullable(),
  summary: z.object({ total: z.number(), present: z.number(), absent: z.number(), unmarked: z.number() }),
  rows: z.array(z.object({
    enrolmentId: uuid, childId: uuid, code: z.string(), name: z.string(), kind: z.enum(['REGULAR', 'COMPENSATION']),
    profile: z.object({ dob: isoDate, gender: z.enum(['MALE', 'FEMALE', 'OTHER']).nullable(), specialNeeds: z.boolean(), parentName: z.string().nullable(), parentPhone: z.string().nullable() }).nullable(),
    status: z.enum(['PRESENT', 'ABSENT', 'UNMARKED']), attendanceId: uuid.nullable(), approvalStatus: z.enum(APPROVALS).nullable(), markedAt: z.date().nullable(), overridden: z.boolean(),
  })),
});

const viewSchema = z.object({
  id: uuid, status: mark, markedAt: z.date(), overridden: z.boolean(), approvalStatus: z.enum(APPROVALS), reviewNote: z.string().nullable(), coachName: z.string().nullable(),
  child: z.object({ id: uuid, code: z.string(), name: z.string(), ageMonths: z.number().int(), gender: z.enum(['MALE', 'FEMALE', 'OTHER']).nullable() }),
  session: z.object({ id: uuid, sessionDate: isoDate, startAt: z.date(), batch: named, center: centre, program: named }),
});

/** /api/v1/sessions/:id/roster, /attendance/batch and /attendance (LLD 2.6). */
export const attendanceRoutes: FastifyPluginAsyncZod<{ attendanceService: AttendanceService }> = async (app, { attendanceService }) => {
  app.get('/sessions/:id/roster', { preHandler: requireStaffReader, schema: { params: idParams, response: { 200: rosterSchema } } },
    async (request) => attendanceService.roster(getAuth(request), request.params.id));

  app.put(
    '/attendance/batch',
    {
      preHandler: requirePermission('attendance:mark'),
      schema: {
        body: z.object({
          sessionId: uuid,
          entries: z.array(z.object({ childId: uuid, status: mark })).min(1).max(100),
          /** Required from the Admin when an existing mark changes (BR-14). */
          reason: z.string().trim().min(3).max(500).optional(),
        }),
        response: { 200: z.object({ saved: z.number().int() }) },
      },
    },
    async (request) => attendanceService.markBatch(getAuth(request), request.body.sessionId, request.body.entries, request.body.reason),
  );

  const tally = z.object({ sessions: z.number().int(), expected: z.number().int(), present: z.number().int(), absent: z.number().int(), unmarked: z.number().int(), ratePct: z.number().nullable() });
  app.get(
    '/attendance/summary',
    {
      preHandler: requireOverviewReader,
      schema: {
        querystring: z.object({ from: isoDate, to: isoDate, centerId: uuid.optional() }),
        response: {
          200: z.object({
            from: isoDate, to: isoDate, totals: tally,
            byCenter: z.array(tally.extend({ centerId: uuid, centerName: z.string() })),
            byBatch: z.array(tally.extend({ batchId: uuid, batchName: z.string(), centerName: z.string() })),
            daily: z.array(tally.extend({ date: isoDate })),
          }),
        },
      },
    },
    async (request) => attendanceService.summary(request.query),
  );

  app.post(
    '/attendance/review',
    {
      preHandler: requirePermission('attendance:override'),
      schema: {
        body: z.object({ attendanceIds: z.array(uuid).min(1).max(500), decision: z.enum(['APPROVE', 'REJECT']), note: z.string().trim().max(300).optional(), confirm: z.literal(true) }),
        response: { 200: z.object({ reviewed: z.number().int() }) },
      },
    },
    async (request) => attendanceService.review(getAuth(request), request.body),
  );

  app.get(
    '/attendance',
    {
      preHandler: requireStaffReader,
      schema: {
        querystring: z.object({ sessionId: uuid.optional(), childId: uuid.optional(), centerId: uuid.optional(), from: isoDate.optional(), to: isoDate.optional(), status: mark.optional() }),
        response: { 200: z.object({ items: z.array(viewSchema) }) },
      },
    },
    async (request) => ({ items: await attendanceService.list(getAuth(request), request.query) }),
  );
};
