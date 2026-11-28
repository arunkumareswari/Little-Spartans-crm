import type { FastifyInstance, FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';
import fp from 'fastify-plugin';
import type { AuthContext } from '../core/context.js';
import { ForbiddenError, UnauthenticatedError } from '../core/errors.js';
import type { Permission } from '../core/permissions.js';
import type { AuthService } from '../modules/identity/auth.service.js';

export const SESSION_COOKIE = 'ls_session';

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthContext | null;
  }
}

export interface AuthPluginOptions {
  authService: AuthService;
}

/**
 * Resolves the session cookie into `request.auth` on every request.
 * Routes opt in to protection with `requireAuth` / `requirePermission`.
 */
export const authPlugin = fp<AuthPluginOptions>(async (app: FastifyInstance, { authService }) => {
  app.decorateRequest('auth', null);

  app.addHook('onRequest', async (request) => {
    const token = request.cookies[SESSION_COOKIE];
    if (!token) return;
    try {
      request.auth = await authService.authenticate(token, { ip: request.ip, requestId: request.id });
    } catch (error) {
      if (!(error instanceof UnauthenticatedError)) throw error;
      // Expired/revoked token: treat as anonymous; protected routes will reject.
    }
  });
});

/** Returns the authenticated context or throws 401. Use inside handlers. */
export function getAuth(request: FastifyRequest): AuthContext {
  if (!request.auth) throw new UnauthenticatedError();
  return request.auth;
}

export const requireAuth: preHandlerHookHandler = async (request: FastifyRequest, _reply: FastifyReply) => {
  getAuth(request);
};

/** Server-side RBAC guard. The user's active role must hold every listed permission. */
export function requirePermission(...permissions: Permission[]): preHandlerHookHandler {
  return async (request: FastifyRequest) => {
    const auth = getAuth(request);
    const missing = permissions.filter((p) => !auth.permissions.has(p));
    if (missing.length > 0) throw new ForbiddenError();
  };
}
