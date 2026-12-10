import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ValidationError } from '../core/errors.js';
import { hashRequest, IDEMPOTENCY_KEY_PATTERN, type IdempotencyRequest } from '../db/idempotency.js';
import { getAuth } from './auth.js';

const keyHeader = z.string().regex(IDEMPOTENCY_KEY_PATTERN);

/**
 * F-11: reads the optional Idempotency-Key header of a create request. Without the header the request
 * behaves as before (undefined). The key is scoped to the signed-in user; the hash covers the method,
 * route, path parameters and the validated body, so the same key on another request is refused.
 */
export function idempotencyOf(request: FastifyRequest, status = 201): IdempotencyRequest | undefined {
  const raw = request.headers['idempotency-key'];
  if (raw === undefined) return undefined;
  const parsed = keyHeader.safeParse(raw);
  if (!parsed.success) {
    throw new ValidationError('Idempotency-Key must be 8 to 128 letters, digits or _ . : -', [{ path: 'headers/idempotency-key', message: 'Invalid Idempotency-Key' }]);
  }
  return {
    key: parsed.data,
    userId: getAuth(request).userId,
    requestHash: hashRequest({ method: request.method, route: request.routeOptions.url ?? request.url, params: request.params, body: request.body }),
    status,
  };
}
