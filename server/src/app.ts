import cookie from '@fastify/cookie';
import { compensationSlotRoutes } from './modules/compensation/compensation-slot.routes.js';
import { reportsRoutes } from './modules/reports/reports.routes.js';
import { settingsRoutes } from './modules/settings/settings.routes.js';
import { whatsappRoutes, whatsappWebhookRoutes } from './modules/whatsapp/whatsapp.routes.js';
import { classPlanRoutes } from './modules/scheduling/class-plan.routes.js';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { Redis } from 'ioredis';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import { randomUUID } from 'node:crypto';
import type { AppConfig } from './config/env.js';
import type { Container } from './container.js';
import { centerRoutes } from './modules/centers/center.routes.js';
import { planRoutes } from './modules/plans/plan.routes.js';
import { offerRoutes } from './modules/offers/offer.routes.js';
import { paymentRoutes } from './modules/payments/payment.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { authRoutes } from './modules/identity/auth.routes.js';
import { userRoutes } from './modules/identity/user.routes.js';
import { legalRoutes } from './modules/legal/legal.routes.js';
import { assignmentRoutes } from './modules/assignments/assignment.routes.js';
import { classMoveRoutes } from './modules/compensation/class-move.routes.js';
import { compensationRoutes } from './modules/compensation/compensation.routes.js';
import { coachAttendanceRoutes } from './modules/coach-attendance/coach-attendance.routes.js';
import { coachRatingRoutes } from './modules/coach-ratings/coach-rating.routes.js';
import { coachIssueRoutes } from './modules/coach-issues/coach-issue.routes.js';
import { observationRoutes } from './modules/observations/observation.routes.js';
import { familyRoutes } from './modules/family/family.routes.js';
import { achievementRoutes } from './modules/achievements/achievement.routes.js';
import { evaluationRoutes } from './modules/evaluations/evaluation.routes.js';
import { leaveRoutes } from './modules/leave/leave.routes.js';
import { attendanceRoutes } from './modules/attendance/attendance.routes.js';
import { equipmentRoutes } from './modules/equipment/equipment.routes.js';
import { coachRoutes } from './modules/coaches/coach.routes.js';
import { kidRoutes } from './modules/kids/kid.routes.js';
import { batchRoutes } from './modules/scheduling/batch.routes.js';
import { holidayRoutes } from './modules/scheduling/holiday.routes.js';
import { sessionRoutes } from './modules/scheduling/session.routes.js';
import { pushRoutes } from './modules/push/push.routes.js';
import { demoRoutes, leadRoutes } from './modules/leads/lead.routes.js';
import { publicRoutes } from './modules/leads/public.routes.js';
import { programRoutes } from './modules/programs/program.routes.js';
import { authPlugin } from './plugins/auth.js';
import { registerErrorHandler } from './plugins/error-handler.js';
import { registerOriginCheck } from './plugins/origin-check.js';
import { registerBodyItemsLimit } from './plugins/body-items-limit.js';

export const API_PREFIX = '/api/v1';

/**
 * CC-02: with REDIS_URL every API process shares one set of counters (global, sign-in and enquiry limits).
 * Without it each process counts in memory, which is right for one process (dev, tests, a single VPS).
 * If Redis is unreachable, requests are let through and the error is logged, so a Redis outage never takes the API down.
 */
function rateLimitStore(app: FastifyInstance, config: AppConfig) {
  if (!config.redisUrl) return {};
  const redis = new Redis(config.redisUrl, { connectTimeout: 1000, maxRetriesPerRequest: 1, enableOfflineQueue: false });
  redis.on('error', (error) => app.log.warn({ err: error }, 'rate-limit redis error'));
  app.addHook('onClose', async () => {
    await redis.quit().catch(() => redis.disconnect());
  });
  return { redis, nameSpace: 'ls-rl:', skipOnError: true };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * F-12: a caller (or Caddy) may pass its own correlation id, but only a well-formed UUID is kept, so a
 * client cannot inject arbitrary text into logs and error bodies. Anything else gets a fresh UUID.
 */
export function requestIdFrom(header: string | string[] | undefined): string {
  return typeof header === 'string' && UUID.test(header) ? header.toLowerCase() : randomUUID();
}

/** Builds the HTTP application. No side effects (no listen) so tests can use `app.inject`. */
export async function buildApp(config: AppConfig, container: Container, logger?: FastifyBaseLogger): Promise<FastifyInstance> {
  const app = Fastify({
    ...(logger ? { loggerInstance: logger } : { logger: false }),
    genReqId: (req) => requestIdFrom(req.headers['x-request-id']),
    // Behind Caddy on the VPS. X-Forwarded-For is believed only from loopback or a private network (Caddy on the
    // Docker network); from any other address request.ip is the socket peer, so a forged header cannot dodge the per-IP limits.
    trustProxy: ['loopback', 'uniquelocal'],
    bodyLimit: 1_048_576,
    // F-07: a client must send the whole request within 30 s, and a socket with no traffic for 60 s is closed.
    // Slow handlers are bounded by Postgres statement_timeout (lib/prisma.ts) and Caddy's response_header_timeout.
    requestTimeout: 30_000,
    connectionTimeout: 60_000,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);
  registerBodyItemsLimit(app);

  await app.register(helmet, { contentSecurityPolicy: false }); // API only; the web app sets its own CSP
  await app.register(cookie);
  // CC-03, two layers. Route limits run after the session is resolved, so they count per signed-in user
  // (per IP when anonymous); sign-in and the enquiry form override this with a per-IP key.
  await app.register(rateLimit, {
    global: true,
    max: config.userRateLimitPerMinute,
    timeWindow: '1 minute',
    keyGenerator: (request) => (request.auth ? `user:${request.auth.userId}` : `ip:${request.ip}`),
    ...rateLimitStore(app, config),
  });
  // The per-IP layer runs before the session lookup, so a flood of requests never reaches the database.
  // createRateLimit (not rateLimit): the plugin runs only one rateLimit hook per request, and the route limit must still run.
  const perIp = app.createRateLimit({ max: config.ipRateLimitPerMinute, timeWindow: '1 minute', keyGenerator: (request) => `ipall:${request.ip}` });
  app.addHook('onRequest', async (request, reply) => {
    const result = await perIp(request);
    if (result.isAllowed || !result.isExceeded) return; // isAllowed is true only for allow-listed keys
    reply.header('retry-after', String(result.ttlInSeconds));
    throw Object.assign(new Error('Too many requests'), { statusCode: 429 });
  });
  registerOriginCheck(app, config.webOrigins);
  await app.register(authPlugin, { authService: container.authService });

  app.addHook('onSend', async (request, reply) => {
    reply.header('x-request-id', request.id);
    // API answers hold personal data (kids' medical notes, coach KYC): never kept in a browser or shared cache.
    // A route that sets its own Cache-Control (for example the check-in photo) keeps it.
    if (!reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store');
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
      await api.register(planRoutes, { prefix: '/membership-plans', planService: container.planService });
      await api.register(offerRoutes, { prefix: '/offers', offerService: container.offerService });
      await api.register(paymentRoutes, { prefix: '/payments', paymentService: container.paymentService });
      await api.register(programRoutes, { prefix: '/programs', programService: container.programService });
      await api.register(batchRoutes, { prefix: '/batches', batchService: container.batchService });
      await api.register(sessionRoutes, { prefix: '/sessions', sessionService: container.sessionService });
      await api.register(classPlanRoutes, { prefix: '/class-plan', classPlanService: container.classPlanService });
      await api.register(compensationSlotRoutes, { prefix: '/compensation-slots', compensationSlotService: container.compensationSlotService });
      await api.register(settingsRoutes, { prefix: '/settings', settingsService: container.settingsService });
      await api.register(whatsappRoutes, { prefix: '/whatsapp', whatsappService: container.whatsappService, campaigns: container.whatsappCampaignService, automations: container.whatsappAutomationService });
      await api.register(pushRoutes, { prefix: '/push', pushService: container.pushService });
      await api.register(whatsappWebhookRoutes, { prefix: '/webhooks/whatsapp', whatsappService: container.whatsappService });
      await api.register(reportsRoutes, { reportsService: container.reportsService });
      await api.register(holidayRoutes, { prefix: '/holidays', holidayService: container.holidayService });
      await api.register(leadRoutes, { prefix: '/leads', leadService: container.leadService });
      await api.register(demoRoutes, { prefix: '/demos', demoService: container.demoService });
      await api.register(publicRoutes, {
        prefix: '/public',
        leadService: container.leadService,
        demoService: container.demoService,
        centerService: container.centerService,
        programService: container.programService,
        enquiryRateLimitPerMinute: config.loginRateLimitPerMinute, // same per-IP limit as sign-in (LOGIN_RATE_LIMIT_PER_MINUTE)
      });
      await api.register(assignmentRoutes, { prefix: '/coach-assignments', assignmentService: container.assignmentService });
      await api.register(equipmentRoutes, { equipmentService: container.equipmentService });
      await api.register(attendanceRoutes, { attendanceService: container.attendanceService });
      await api.register(leaveRoutes, { leaveService: container.leaveService });
      await api.register(coachRatingRoutes, { coachRatingService: container.coachRatingService });
      await api.register(coachIssueRoutes, { coachIssueService: container.coachIssueService });
      await api.register(evaluationRoutes, { evaluationService: container.evaluationService });
      await api.register(achievementRoutes, { achievementService: container.achievementService });
      await api.register(observationRoutes, { observationService: container.observationService });
      await api.register(familyRoutes, { familyService: container.familyService });
      await api.register(coachAttendanceRoutes, { coachAttendanceService: container.coachAttendanceService });
      await api.register(classMoveRoutes, { classMoveService: container.classMoveService });
      await api.register(compensationRoutes, { compensationService: container.compensationService });
      await api.register(coachRoutes, { prefix: '/coaches', coachService: container.coachService, coachSensitiveService: container.coachSensitiveService });
      await api.register(kidRoutes, { kidQueryService: container.kidQueryService, kidService: container.kidService, enrolmentService: container.enrolmentService });
    },
    { prefix: API_PREFIX },
  );

  return app;
}
