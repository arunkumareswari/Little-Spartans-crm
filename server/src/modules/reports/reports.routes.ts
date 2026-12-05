import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import { isoDate, uuid } from '../scheduling/scheduling.schemas.js';
import { EXPORT_ENTITIES } from './reports.repository.js';
import type { ReportsService } from './reports.service.js';

const summary = z.object({
  children: z.object({ total: z.number(), enrolled: z.number() }),
  coaches: z.number(),
  leads: z.object({ total: z.number(), converted: z.number(), bySource: z.array(z.object({ source: z.string(), count: z.number() })) }),
  attendance: z.object({ present: z.number(), absent: z.number() }),
  programs: z.array(z.object({ name: z.string(), students: z.number() })),
  joined: z.array(z.string()),
});

/** /api/v1/analytics and /api/v1/exports (Admin reporting). */
export const reportsRoutes: FastifyPluginAsyncZod<{ reportsService: ReportsService }> = async (app, { reportsService }) => {
  app.get('/analytics/summary', { preHandler: requirePermission('bi:read'), schema: { response: { 200: summary } } }, async () => reportsService.summary());

  // `customer:list` is held by the Admin only: exports contain contact details.
  app.get(
    '/exports/:entity',
    {
      preHandler: requirePermission('customer:list'),
      schema: {
        params: z.object({ entity: z.enum(EXPORT_ENTITIES) }),
        querystring: z.object({ from: isoDate.optional(), to: isoDate.optional(), programId: uuid.optional() }),
        response: { 200: z.object({ items: z.array(z.record(z.string())) }) },
      },
    },
    async (request) => ({ items: await reportsService.export(getAuth(request), request.params.entity, request.query) }),
  );
};
