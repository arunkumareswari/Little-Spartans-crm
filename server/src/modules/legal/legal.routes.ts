import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getAuth, requirePermissionDuringTerms, requireSession } from '../../plugins/auth.js';
import type { LegalService } from './legal.service.js';

const TYPES = ['TERMS', 'PRIVACY_NOTICE', 'PARENT_DOS_DONTS', 'COACH_CODE'] as const;

const documentSchema = z.object({
  id: z.string().uuid(),
  type: z.enum(TYPES),
  version: z.string(),
  contentMd: z.string(),
  requiresAcceptance: z.boolean(),
  publishedAt: z.date().nullable(),
});

const idParams = z.object({ id: z.string().uuid() });

/**
 * /api/v1/legal-documents (LLD 2.1). Reading and accepting work while the
 * TERMS_PENDING gate is active, since that is how the gate is cleared.
 */
export const legalRoutes: FastifyPluginAsyncZod<{ legalService: LegalService }> = async (app, { legalService }) => {
  app.get('/', { preHandler: requirePermissionDuringTerms('legal:publish'), schema: { response: { 200: z.object({ items: z.array(documentSchema) }) } } },
    async () => ({ items: await legalService.list() }));

  app.post(
    '/',
    {
      preHandler: requirePermissionDuringTerms('legal:publish'),
      schema: {
        body: z.object({
          type: z.enum(TYPES),
          version: z.string().trim().min(1).max(20).regex(/^[\w.-]+$/, 'Use letters, numbers, dots or dashes (e.g. 2026.1)'),
          contentMd: z.string().trim().min(50, 'The document looks too short').max(100_000),
          requiresAcceptance: z.boolean().default(true),
        }),
        response: { 201: documentSchema },
      },
    },
    async (request, reply) => reply.status(201).send(await legalService.publish(getAuth(request), request.body)),
  );

  app.get('/pending', { preHandler: requireSession, schema: { response: { 200: z.object({ items: z.array(documentSchema) }) } } },
    async (request) => ({ items: await legalService.pending(getAuth(request)) }));

  app.get('/:id', { preHandler: requireSession, schema: { params: idParams, response: { 200: documentSchema } } },
    async (request) => legalService.get(getAuth(request), request.params.id));

  app.post(
    '/:id/accept',
    {
      preHandler: requireSession,
      schema: {
        params: idParams,
        body: z.object({ scrolledToEnd: z.literal(true, { errorMap: () => ({ message: 'Please read the whole document first' }) }) }),
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      await legalService.accept(getAuth(request), request.params.id, { userAgent: request.headers['user-agent'] });
      return reply.status(204).send(null);
    },
  );
};
