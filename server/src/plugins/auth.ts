import type { FastifyInstance, FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';
import fp from 'fastify-plugin';
import type { AccessGate, AuthContext } from '../core/context.js';
import { ForbiddenError, GateError, UnauthenticatedError } from '../core/errors.js';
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

/**
 * Signed in, but gates (MFA setup, T&C) may still be pending. Only for the
 * endpoints that resolve those gates: /auth/me, /auth/mfa/*, /legal-documents.
 */
export const requireSession: preHandlerHookHandler = async (request: FastifyRequest, _reply: FastifyReply) => {
  getAuth(request);
};

/** Signed in AND all gates cleared (except any explicitly allowed). Every normal endpoint uses this. */
export function getClearedAuth(request: FastifyRequest, allowedGates: readonly AccessGate[] = []): AuthContext {
  const auth = getAuth(request);
  const gate = auth.gates.find((g) => !allowedGates.includes(g));
  if (gate) throw new GateError(gate);
  return auth;
}

export const requireAuth: preHandlerHookHandler = async (request: FastifyRequest, _reply: FastifyReply) => {
  getClearedAuth(request);
};

/** Server-side RBAC guard. The user's active role must hold every listed permission. */
export function requirePermission(...permissions: Permission[]): preHandlerHookHandler {
  return async (request: FastifyRequest) => {
    const auth = getClearedAuth(request);
    const missing = permissions.filter((p) => !auth.permissions.has(p));
    if (missing.length > 0) throw new ForbiddenError();
  };
}

/**
 * Like requirePermission, but still works while TERMS_PENDING is active. Used only for
 * publishing legal documents, so an admin can fix a document without accepting it first.
 */
export function requirePermissionDuringTerms(...permissions: Permission[]): preHandlerHookHandler {
  return async (request: FastifyRequest) => {
    const auth = getClearedAuth(request, ['TERMS_PENDING']);
    if (permissions.some((p) => !auth.permissions.has(p))) throw new ForbiddenError();
  };
}
