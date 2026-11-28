import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import { randomUUID } from 'node:crypto';
import type { AppConfig } from './config/env.js';
import type { Container } from './container.js';
import { centerRoutes } from './modules/centers/center.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { authRoutes } from './modules/identity/auth.routes.js';
import { programRoutes } from './modules/programs/program.routes.js';
import { authPlugin } from './plugins/auth.js';
import { registerErrorHandler } from './plugins/error-handler.js';
import { registerOriginCheck } from './plugins/origin-check.js';

export const API_PREFIX = '/api/v1';

/** Builds the HTTP application. No side effects (no listen) so tests can use `app.inject`. */
export async function buildApp(config: AppConfig, container: Container): Promise<FastifyInstance> {
  const app = Fastify({
    logger: config.nodeEnv === 'test' ? false : {
      level: config.logLevel,
      redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
      ...(config.nodeEnv === 'development' ? { transport: { target: 'pino-pretty' } } : {}),
    },
    genReqId: (req) => (req.headers['x-request-id'] as string | undefined)?.slice(0, 64) || randomUUID(),
    trustProxy: true, // behind Caddy on the VPS
    bodyLimit: 1_048_576,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);

  await app.register(helmet, { contentSecurityPolicy: false }); // API only; the web app sets its own CSP
  await app.register(cookie);
  await app.register(rateLimit, { global: true, max: 300, timeWindow: '1 minute' });
  registerOriginCheck(app, config.webOrigins);
  await app.register(authPlugin, { authService: container.authService });

  app.addHook('onSend', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });

  await app.register(
    async (api) => {
      await api.register(healthRoutes, { health: container.health });
      await api.register(authRoutes, { prefix: '/auth', authService: container.authService, cookieSecure: config.cookieSecure, loginRateLimitPerMinute: config.loginRateLimitPerMinute });
      await api.register(centerRoutes, { prefix: '/centers', centerService: container.centerService });
      await api.register(programRoutes, { prefix: '/programs', programService: container.programService });
    },
    { prefix: API_PREFIX },
  );

  return app;
}
