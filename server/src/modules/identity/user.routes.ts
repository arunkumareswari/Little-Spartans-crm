import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { confirmedChangeSchema, pageSchema, paginationQuerySchema } from '../../core/pagination.js';
import { ROLES } from '../../core/permissions.js';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import { STAFF_ROLES, type UserAdminService } from './user-admin.service.js';

const userSchema = z.object({
  id: z.string().uuid(),
  email: z.string().nullable(),
  phoneE164: z.string().nullable(),
  fullName: z.string(),
  status: z.enum(['INVITED', 'ACTIVE', 'SUSPENDED']),
  roles: z.array(z.enum(ROLES)),
  mfaEnabled: z.boolean(),
  lastLoginAt: z.date().nullable(),
  createdAt: z.date(),
});

const staffRoles = z.array(z.enum(STAFF_ROLES)).min(1, 'Choose at least one role').max(3);
const idParams = z.object({ id: z.string().uuid() });

/** /api/v1/users: staff accounts (UC-71). Admin only (`user:manage`). */
export const userRoutes: FastifyPluginAsyncZod<{ userAdminService: UserAdminService }> = async (app, { userAdminService }) => {
  const guard = requirePermission('user:manage');

  app.get(
    '/',
    {
      preHandler: guard,
      schema: {
        querystring: paginationQuerySchema.extend({
          role: z.enum(ROLES).optional(),
          status: z.enum(['INVITED', 'ACTIVE', 'SUSPENDED']).optional(),
          search: z.string().trim().max(100).optional(),
        }),
        response: { 200: pageSchema(userSchema) },
      },
    },
    async (request) => userAdminService.list(request.query),
  );

  app.post(
    '/',
    {
      preHandler: guard,
      schema: {
        body: z.object({
          email: z.string().trim().email().max(254),
          fullName: z.string().trim().min(2).max(120),
          phone: z.string().trim().max(20).nullable().optional(),
          roles: staffRoles,
        }),
        response: { 201: z.object({ user: userSchema, inviteUrl: z.string().url() }) },
      },
    },
    async (request, reply) => reply.status(201).send(await userAdminService.invite(getAuth(request), request.body)),
  );

  app.patch(
    '/:id',
    {
      preHandler: guard,
      schema: {
        params: idParams,
        body: confirmedChangeSchema
          .extend({
            status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
            roles: staffRoles.optional(),
            resetMfa: z.literal(true).optional(),
            fullName: z.string().trim().min(2).max(120).optional(),
            email: z.string().trim().email().max(254).optional(),
            phone: z.string().trim().max(20).nullable().optional(),
          })
          .refine((b) => b.status !== undefined || b.roles !== undefined || b.resetMfa || b.fullName !== undefined || b.email !== undefined || b.phone !== undefined, 'Nothing to update'),
        response: { 200: userSchema },
      },
    },
    async (request) => {
      const { confirm, reason, ...changes } = request.body;
      return userAdminService.update(getAuth(request), request.params.id, changes, { confirm, reason });
    },
  );

  app.post(
    '/:id/resend-invite',
    { preHandler: guard, schema: { params: idParams, response: { 200: z.object({ inviteUrl: z.string().url() }) } } },
    async (request) => userAdminService.resendInvite(getAuth(request), request.params.id),
  );

  app.post(
    '/:id/login-link',
    { preHandler: guard, schema: { params: idParams, response: { 200: z.object({ url: z.string().url(), kind: z.enum(['INVITE', 'RESET']) }) } } },
    async (request) => userAdminService.loginLink(getAuth(request), request.params.id),
  );
};
