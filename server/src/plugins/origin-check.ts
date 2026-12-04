import type { FastifyInstance } from 'fastify';
import { ForbiddenError } from '../core/errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence in depth (on top of SameSite=Lax cookies): state-changing
 * requests that carry an Origin header must come from an allowed web origin.
 */
export function registerOriginCheck(app: FastifyInstance, allowedOrigins: readonly string[]): void {
  const allowed = new Set(allowedOrigins);
  app.addHook('onRequest', async (request) => {
    if (SAFE_METHODS.has(request.method)) return;
    const origin = request.headers.origin;
    if (origin && !allowed.has(origin)) {
      throw new ForbiddenError('Request origin is not allowed');
    }
  });
}
