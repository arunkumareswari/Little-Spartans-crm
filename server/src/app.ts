import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import { randomUUID } from 'node:crypto';
import type { AppConfig } from './config/env.js';
import type { Container } from './container.js';
import { centerRoutes } from './modules/centers/center.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { authRoutes } from './modules/identity/auth.routes.js';
import { userRoutes } from './modules/identity/user.routes.js';
import { legalRoutes } from './modules/legal/legal.routes.js';
import { kidRoutes } from './modules/kids/kid.routes.js';
import { batchRoutes } from './modules/scheduling/batch.routes.js';
import { holidayRoutes } from './modules/scheduling/holiday.routes.js';
import { sessionRoutes } from './modules/scheduling/session.routes.js';
import { programRoutes } from './modules/programs/program.routes.js';
import { authPlugin } from './plugins/auth.js';
import { registerErrorHandler } from './plugins/error-handler.js';
import { registerOriginCheck } from './plugins/origin-check.js';

export const API_PREFIX = '/api/v1';

/** Builds the HTTP application. No side effects (no listen) so tests can use `app.inject`. */
export async function buildApp(config: AppConfig, container: Container, logger?: FastifyBaseLogger): Promise<FastifyInstance> {
  const app = Fastify({
    ...(logger ? { loggerInstance: logger } : { logger: false }),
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
      await api.register(authRoutes, {
        prefix: '/auth',
        authService: container.authService,
        otpLoginService: container.otpLoginService,
        mfaService: container.mfaService,
        accountService: container.accountService,
        cookieSecure: config.cookieSecure,
        loginRateLimitPerMinute: config.loginRateLimitPerMinute,
      });
      await api.register(userRoutes, { prefix: '/users', userAdminService: container.userAdminService });
      await api.register(legalRoutes, { prefix: '/legal-documents', legalService: container.legalService });
      await api.register(centerRoutes, { prefix: '/centers', centerService: container.centerService });
      await api.register(programRoutes, { prefix: '/programs', programService: container.programService });
      await api.register(batchRoutes, { prefix: '/batches', batchService: container.batchService });
      await api.register(sessionRoutes, { prefix: '/sessions', sessionService: container.sessionService });
      await api.register(holidayRoutes, { prefix: '/holidays', holidayService: container.holidayService });
      await api.register(kidRoutes, { kidQueryService: container.kidQueryService, kidService: container.kidService, enrolmentService: container.enrolmentService });
    },
    { prefix: API_PREFIX },
  );

  return app;
}
