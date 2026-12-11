import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { hasZodFastifySchemaValidationErrors, isResponseSerializationError } from 'fastify-type-provider-zod';
import { AccountLockedError, AppError } from '../core/errors.js';

interface Problem {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  errors?: unknown;
  requestId: string;
}

function send(reply: FastifyReply, problem: Problem) {
  return reply.status(problem.status).type('application/problem+json').send(problem);
}

/** Maps every error to an RFC 9457 problem+json response. Never leaks internals. */
export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
    const requestId = request.id;

    if (hasZodFastifySchemaValidationErrors(error)) {
      return send(reply, {
        type: 'about:blank', title: 'Validation failed', status: 400, code: 'VALIDATION_ERROR',
        detail: 'One or more fields are invalid',
        errors: error.validation.map((v) => ({ path: v.instancePath || v.params?.issue?.path?.join('.'), message: v.message })),
        requestId,
      });
    }

    if (error instanceof AppError) {
      if (error instanceof AccountLockedError) {
        reply.header('Retry-After', Math.max(1, Math.ceil((error.lockedUntil.getTime() - Date.now()) / 1000)));
      }
      return send(reply, {
        type: 'about:blank', title: error.message, status: error.status, code: error.code,
        detail: error.message, ...(error.details !== undefined ? { errors: error.details } : {}), requestId,
      });
    }

    // A unique constraint caught by the database (two records with the same name or code).
    if ((error as { code?: string }).code === 'P2002') {
      return send(reply, {
        type: 'about:blank', title: 'Already exists', status: 409, code: 'DUPLICATE',
        detail: 'A record with the same name or code already exists.', requestId,
      });
    }

    // Races the services did not catch: a linked row was removed or is still in use, or the record is already gone.
    if ((error as { code?: string }).code === 'P2003') {
      request.log.warn({ err: error }, 'Foreign key conflict');
      return send(reply, {
        type: 'about:blank', title: 'Linked record conflict', status: 409, code: 'REFERENCE_CONFLICT',
        detail: 'This change conflicts with a linked record. Refresh and try again.', requestId,
      });
    }
    if ((error as { code?: string }).code === 'P2025') {
      request.log.warn({ err: error }, 'Record not found');
      return send(reply, {
        type: 'about:blank', title: 'Not found', status: 404, code: 'NOT_FOUND',
        detail: 'That record no longer exists. Refresh and try again.', requestId,
      });
    }

    if (error.statusCode === 429) {
      return send(reply, {
        type: 'about:blank', title: 'Too many requests', status: 429, code: 'RATE_LIMITED',
        detail: 'Please slow down and try again shortly', requestId,
      });
    }

    if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500 && !isResponseSerializationError(error)) {
      return send(reply, {
        type: 'about:blank', title: error.message, status: error.statusCode, code: error.code ?? 'BAD_REQUEST',
        detail: error.message, requestId,
      });
    }

    request.log.error({ err: error }, 'Unhandled error');
    return send(reply, {
      type: 'about:blank', title: 'Internal server error', status: 500, code: 'INTERNAL_ERROR',
      detail: 'Something went wrong. Please try again.', requestId,
    });
  });

  app.setNotFoundHandler((request, reply) =>
    send(reply, {
      type: 'about:blank', title: 'Not found', status: 404, code: 'ROUTE_NOT_FOUND',
      detail: `${request.method} ${request.url} does not exist`, requestId: request.id,
    }),
  );
}
