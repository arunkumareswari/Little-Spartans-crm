import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { confirmedChangeSchema } from '../../core/pagination.js';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import { idempotencyOf } from '../../plugins/idempotency.js';
import { idParams } from '../scheduling/scheduling.schemas.js';
import type { EnrolmentService } from './enrolment.service.js';
import type { KidQueryService } from './kid-query.service.js';
import type { KidService } from './kid.service.js';
import {
  addEnrolmentBody, addGuardianBody, consentParams, enrolNewKidBody, guardianParams, kidDetailSchema, classKidPageSchema, kidListQuery, kidPageSchema, kidParams,
  kidSummaryQuery, kidSummarySchema, lookupQuery, lookupSchema, previewBody, classDaySchema, previewSchema, recordConsentBody, sensitiveBody, sensitiveSchema,
  updateGuardianBody, updateKidBody, whatsappConsentBody, withdrawBody,
} from './kid.schemas.js';

interface Deps {
  kidQueryService: KidQueryService;
  kidService: KidService;
  enrolmentService: EnrolmentService;
}

/**
 * Kids, parents and enrolments (plan 03 §6). Every endpoint needs `customer:list`, which only ADMIN holds:
 * parents also hold `customer:read/write` for their own data later and must never reach these routes.
 */
export const kidRoutes: FastifyPluginAsyncZod<Deps> = async (app, { kidQueryService, kidService, enrolmentService }) => {
  const list = requirePermission('customer:list');
  const edit = requirePermission('customer:list', 'customer:write');
  const enrol = requirePermission('customer:list', 'enrolment:write');
  const detail = (id: string) => kidQueryService.detail(id);

  app.get('/kids', { preHandler: list, schema: { querystring: kidListQuery, response: { 200: kidPageSchema } } }, async (request) => kidQueryService.list(request.query));
  // The Super Coach needs the class lists but not the parents (`coach_assignment:write`: Admin and Super Coach).
  app.get('/kids/class-list', { preHandler: requirePermission('attendance:read', 'coach_assignment:write'), schema: { querystring: kidListQuery, response: { 200: classKidPageSchema } } }, async (request) => kidQueryService.list(request.query));
  app.get('/kids/summary', { preHandler: list, schema: { querystring: kidSummaryQuery, response: { 200: kidSummarySchema } } }, async (request) => kidQueryService.summary(request.query));
  app.get('/kids/:id', { preHandler: list, schema: { params: kidParams, response: { 200: kidDetailSchema } } }, async (request) => detail(request.params.id));

  const comment = z.object({ id: z.string().uuid(), body: z.string(), authorName: z.string(), createdAt: z.date() });
  app.get('/kids/:id/comments', { preHandler: list, schema: { params: kidParams, response: { 200: z.object({ items: z.array(comment) }) } } }, async (request) => ({ items: await kidService.comments(request.params.id) }));
  app.post('/kids/:id/comments', { preHandler: edit, schema: { params: kidParams, body: z.object({ body: z.string().trim().min(1).max(1000) }), response: { 201: comment } } }, async (request, reply) =>
    reply.status(201).send(await kidService.addComment(getAuth(request), request.params.id, request.body.body)),
  );

  app.get('/parents/lookup', { preHandler: list, schema: { querystring: lookupQuery, response: { 200: lookupSchema } } }, async (request) => kidQueryService.lookupParent(request.query.phone));

  app.post(
    '/enrolments/preview',
    { preHandler: enrol, schema: { body: previewBody, response: { 200: previewSchema } } },
    async (request) => enrolmentService.preview({ batchId: request.body.batchId, startDate: request.body.startDate, planId: request.body.planId, sessionsTotal: request.body.sessionsTotal, dob: request.body.dob ?? '', childId: request.body.childId }),
  );

  app.post(
    '/kids',
    { preHandler: requirePermission('customer:list', 'customer:write', 'enrolment:write'), schema: { body: enrolNewKidBody, response: { 201: kidDetailSchema } } },
    async (request, reply) => {
      const { childId } = await enrolmentService.enrolNewKid(getAuth(request), request.body, idempotencyOf(request));
      return reply.status(201).send(await detail(childId));
    },
  );

  app.patch('/kids/:id', { preHandler: edit, schema: { params: kidParams, body: updateKidBody, response: { 200: kidDetailSchema } } }, async (request) => {
    await kidService.update(getAuth(request), request.params.id, request.body);
    return detail(request.params.id);
  });

  app.post('/kids/:id/guardians', { preHandler: edit, schema: { params: kidParams, body: addGuardianBody, response: { 201: kidDetailSchema } } }, async (request, reply) => {
    await kidService.addGuardian(getAuth(request), request.params.id, request.body);
    return reply.status(201).send(await detail(request.params.id));
  });

  app.patch('/kids/:id/guardians/:parentId', { preHandler: edit, schema: { params: guardianParams, body: updateGuardianBody, response: { 200: kidDetailSchema } } }, async (request) => {
    const { phone, ...rest } = request.body;
    await kidService.updateGuardian(getAuth(request), request.params.id, request.params.parentId, { ...rest, ...(phone ? { phone: { value: phone.value, change: { confirm: true, reason: phone.reason } } } : {}) });
    return detail(request.params.id);
  });

  app.post('/kids/:id/guardians/:parentId/invite', { preHandler: edit, schema: { params: guardianParams, response: { 200: z.object({ link: z.string() }) } } }, async (request) =>
    kidService.inviteGuardian(getAuth(request), request.params.id, request.params.parentId),
  );

  app.delete('/kids/:id', { preHandler: edit, schema: { params: kidParams, body: confirmedChangeSchema, response: { 204: z.null() } } }, async (request, reply) => {
    await kidService.remove(getAuth(request), request.params.id, request.body);
    return reply.code(204).send(null);
  });

  app.delete('/kids/:id/guardians/:parentId', { preHandler: edit, schema: { params: guardianParams, body: confirmedChangeSchema, response: { 200: kidDetailSchema } } }, async (request) => {
    await kidService.removeGuardian(getAuth(request), request.params.id, request.params.parentId, request.body);
    return detail(request.params.id);
  });

  app.put('/kids/:id/guardians/:parentId/whatsapp-consent', { preHandler: edit, schema: { params: guardianParams, body: whatsappConsentBody, response: { 200: kidDetailSchema } } }, async (request) => {
    await kidService.setWhatsappConsent(getAuth(request), request.params.id, request.params.parentId, request.body);
    return detail(request.params.id);
  });

  app.post('/kids/:id/consents', { preHandler: edit, schema: { params: kidParams, body: recordConsentBody, response: { 201: kidDetailSchema } } }, async (request, reply) => {
    await kidService.recordConsent(getAuth(request), request.params.id, request.body);
    return reply.status(201).send(await detail(request.params.id));
  });

  app.post('/kids/:id/consents/:consentId/withdraw', { preHandler: edit, schema: { params: consentParams, body: confirmedChangeSchema, response: { 200: kidDetailSchema } } }, async (request) => {
    await kidService.withdrawConsent(getAuth(request), request.params.id, request.params.consentId, request.body);
    return detail(request.params.id);
  });

  app.post('/kids/:id/enrolments', { preHandler: enrol, schema: { params: kidParams, body: addEnrolmentBody, response: { 201: kidDetailSchema } } }, async (request, reply) => {
    await enrolmentService.addEnrolment(getAuth(request), request.params.id, request.body);
    return reply.status(201).send(await detail(request.params.id));
  });

  app.get('/enrolments/:id/classes', { preHandler: list, schema: { params: idParams, response: { 200: z.object({ items: z.array(classDaySchema) }) } } }, async (request) => ({ items: await kidQueryService.classes(request.params.id) }));

  app.post('/enrolments/:id/withdraw', { preHandler: enrol, schema: { params: idParams, body: withdrawBody, response: { 200: kidDetailSchema } } }, async (request) => {
    const { childId } = await enrolmentService.withdraw(getAuth(request), request.params.id, request.body);
    return detail(childId);
  });

  // A pending pack (enrolled, waiting for payment) joins the class lists once the payment is recorded.
  app.post('/enrolments/:id/activate', { preHandler: enrol, schema: { params: idParams, response: { 200: kidDetailSchema } } }, async (request) => {
    const { childId } = await enrolmentService.activate(getAuth(request), request.params.id);
    return detail(childId);
  });

  app.get('/kids/:id/sensitive', { preHandler: requirePermission('customer:list', 'child_sensitive:read'), schema: { params: kidParams, response: { 200: sensitiveSchema } } }, async (request) =>
    kidService.readSensitive(getAuth(request), request.params.id),
  );

  app.put('/kids/:id/sensitive', { preHandler: requirePermission('customer:list', 'child_sensitive:write'), schema: { params: kidParams, body: sensitiveBody, response: { 200: z.object({ ok: z.literal(true) }) } } }, async (request) => {
    await kidService.writeSensitive(getAuth(request), request.params.id, request.body);
    return { ok: true as const };
  });
};
