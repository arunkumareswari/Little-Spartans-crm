import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { PERMISSIONS, ROLES } from '../../core/permissions.js';
import { getAuth, requireAuth, SESSION_COOKIE } from '../../plugins/auth.js';
import type { AuthService } from './auth.service.js';

const loginBody = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

const currentUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().nullable(),
  fullName: z.string(),
  roles: z.array(z.enum(ROLES)),
  activeRole: z.enum(ROLES),
  permissions: z.array(z.enum(PERMISSIONS)),
  mustResetPassword: z.boolean(),
});

export interface AuthRoutesOptions {
  authService: AuthService;
  cookieSecure: boolean;
  loginRateLimitPerMinute: number;
}

/** /api/v1/auth: identity endpoints (LLD 2.1). */
export const authRoutes: FastifyPluginAsyncZod<AuthRoutesOptions> = async (app, { authService, cookieSecure, loginRateLimitPerMinute }) => {
  app.post(
    '/login',
    {
      schema: { body: loginBody, response: { 200: z.object({ user: currentUserSchema }) } },
      // Brute-force protection per IP, on top of per-account lockout.
      config: { rateLimit: { max: loginRateLimitPerMinute, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const { email, password } = request.body;
      const result = await authService.login(email, password, {
        ip: request.ip, userAgent: request.headers['user-agent'], requestId: request.id,
      });
      reply.setCookie(SESSION_COOKIE, result.token, {
        httpOnly: true,
        secure: cookieSecure,
        sameSite: 'lax',
        path: '/',
        expires: result.expiresAt,
      });
      return { user: result.user };
    },
  );

  app.post('/logout', { preHandler: requireAuth, schema: { response: { 204: z.null() } } }, async (request, reply) => {
    await authService.logout(getAuth(request));
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.status(204).send(null);
  });

  app.get('/me', { preHandler: requireAuth, schema: { response: { 200: currentUserSchema } } }, async (request) =>
    authService.currentUser(getAuth(request)),
  );
};
