import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getAuth, requirePermission } from '../../plugins/auth.js';
import type { FamilyService } from './family.service.js';

const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const childSchema = z.object({
  id: z.string().uuid(), code: z.string(), name: z.string(), dob: iso,
  enrolments: z.array(z.object({ batchId: z.string().uuid(), batchName: z.string(), programName: z.string(), centerName: z.string(), startDate: iso })),
});

/** /api/v1/family: the signed-in parent's own children. */
export const familyRoutes: FastifyPluginAsyncZod<{ familyService: FamilyService }> = async (app, { familyService }) => {
  app.get('/family/children', { preHandler: requirePermission('customer:read'), schema: { response: { 200: z.object({ items: z.array(childSchema) }) } } },
    async (request) => ({ items: await familyService.children(getAuth(request)) }));
};
