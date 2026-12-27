import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getAuth, requireAuth, requirePermission } from '../../plugins/auth.js';
import type { SettingsService } from './settings.service.js';

const year = z.object({ academicYear: z.string().regex(/^\d{4}-\d{4}$/, 'Use the form 2026-2027').nullable() });

const profile = z.object({
  name: z.string().trim().min(2).max(120),
  tagline: z.string().trim().max(200),
  phone: z.string().trim().max(30),
  email: z.string().trim().email().max(254),
  website: z.string().trim().max(200).regex(/^(https?:\/\/\S+)?$/, 'Use a full address starting with http'),
});
const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Use the form #RRGGBB');
const colors = z.object({ warmCream: hex, spartanOrange: hex, navyBlue: hex, pureWhite: hex });

/** /api/v1/settings. Anyone signed in reads; `master:write` (admin) changes. */
export const settingsRoutes: FastifyPluginAsyncZod<{ settingsService: SettingsService }> = async (app, { settingsService }) => {
  app.get(
    '/recent-activity',
    { preHandler: requirePermission('audit:read'), schema: { response: { 200: z.object({ items: z.array(z.object({ id: z.string(), action: z.string(), actorName: z.string().nullable(), createdAt: z.date() })) }) } } },
    async () => ({ items: await settingsService.recentActivity() }),
  );

  app.get(
    '/audit-log',
    {
      preHandler: requirePermission('audit:read'),
      schema: {
        querystring: z.object({ includeSignIns: z.enum(['true', 'false']).default('false'), limit: z.coerce.number().int().min(1).max(500).default(200) }),
        response: {
          200: z.object({
            items: z.array(z.object({
              id: z.string(), action: z.string(), entityType: z.string(), actorName: z.string().nullable(), actorRole: z.string().nullable(), subject: z.string().nullable(),
              reason: z.string().nullable(), ip: z.string().nullable(), createdAt: z.date(),
            })),
          }),
        },
      },
    },
    async (request) => ({ items: await settingsService.auditTrail({ includeSignIns: request.query.includeSignIns === 'true', limit: request.query.limit }) }),
  );

  app.get(
    '/role-permissions',
    { preHandler: requirePermission('user:manage'), schema: { response: { 200: z.object({ items: z.array(z.object({ role: z.string(), permission: z.string() })) }) } } },
    async () => ({ items: await settingsService.rolePermissions() }),
  );

  app.get('/academy-profile', { preHandler: requireAuth, schema: { response: { 200: z.object({ profile: profile.nullable() }) } } },
    async () => ({ profile: await settingsService.academyProfile() }));

  app.put('/academy-profile', { preHandler: requirePermission('master:write'), schema: { body: profile, response: { 204: z.null() } } }, async (request, reply) => {
    await settingsService.setAcademyProfile(getAuth(request), request.body);
    return reply.status(204).send(null);
  });

  app.get('/brand-palette', { preHandler: requireAuth, schema: { response: { 200: z.object({ colors: colors.nullable() }) } } },
    async () => ({ colors: await settingsService.brandPalette() }));

  app.put(
    '/brand-palette',
    { preHandler: requirePermission('master:write'), schema: { body: z.object({ colors: colors.nullable(), note: z.string().trim().max(300).optional() }), response: { 204: z.null() } } },
    async (request, reply) => {
      await settingsService.setBrandPalette(getAuth(request), request.body.colors, request.body.note);
      return reply.status(204).send(null);
    },
  );

  app.get('/academic-year', { preHandler: requireAuth, schema: { response: { 200: year } } }, async () => settingsService.academicYear());

  app.put(
    '/academic-year',
    { preHandler: requirePermission('master:write'), schema: { body: z.object({ academicYear: year.shape.academicYear.unwrap() }), response: { 200: year } } },
    async (request) => settingsService.setAcademicYear(getAuth(request), request.body.academicYear),
  );
};
