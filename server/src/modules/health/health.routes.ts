import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

export interface HealthCheck {
  /** Resolves when the database answers; rejects otherwise. */
  pingDatabase(): Promise<void>;
}

/** GET /api/v1/health: liveness + readiness for Docker/Caddy/uptime monitoring. */
export const healthRoutes: FastifyPluginAsyncZod<{ health: HealthCheck }> = async (app, { health }) => {
  app.get(
    '/health',
    { schema: { response: { 200: z.object({ status: z.literal('ok'), database: z.literal('up') }), 503: z.object({ status: z.literal('degraded'), database: z.literal('down') }) } } },
    async (_request, reply) => {
      try {
        await health.pingDatabase();
        return { status: 'ok' as const, database: 'up' as const };
      } catch {
        return reply.status(503).send({ status: 'degraded' as const, database: 'down' as const });
      }
    },
  );
};
