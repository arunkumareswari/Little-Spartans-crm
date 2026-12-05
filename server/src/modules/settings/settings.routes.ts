import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getAuth, requireAuth, requirePermission } from '../../plugins/auth.js';
import type { SettingsService } from './settings.service.js';

const year = z.object({ academicYear: z.string().regex(/^\d{4}-\d{4}$/, 'Use the form 2026-2027').nullable() });

/** /api/v1/settings. Anyone signed in reads; `master:write` (admin) changes. */
export const settingsRoutes: FastifyPluginAsyncZod<{ settingsService: SettingsService }> = async (app, { settingsService }) => {
  app.get(
    '/recent-activity',
    { preHandler: requirePermission('audit:read'), schema: { response: { 200: z.object({ items: z.array(z.object({ id: z.string(), action: z.string(), actorName: z.string().nullable(), createdAt: z.date() })) }) } } },
    async () => ({ items: await settingsService.recentActivity() }),
  );

  app.get('/academic-year', { preHandler: requireAuth, schema: { response: { 200: year } } }, async () => settingsService.academicYear());

  app.put(
    '/academic-year',
    { preHandler: requirePermission('master:write'), schema: { body: z.object({ academicYear: year.shape.academicYear.unwrap() }), response: { 200: year } } },
    async (request) => settingsService.setAcademicYear(getAuth(request), request.body.academicYear),
  );
};
