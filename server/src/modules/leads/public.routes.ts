import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { CenterService } from '../centers/center.service.js';
import type { ProgramService } from '../programs/program.service.js';
import type { LeadService } from './lead.service.js';
import { webEnquiryInput } from './lead.schemas.js';

interface PublicRoutesOptions {
  leadService: LeadService;
  centerService: CenterService;
  programService: ProgramService;
  /** Requests per minute per IP for the form (it is open to the whole internet). */
  enquiryRateLimitPerMinute: number;
}

const accepted = z.object({ message: z.string() });
const centerOption = z.object({ id: z.string().uuid(), name: z.string(), address: z.string() });
const programOption = z.object({ id: z.string().uuid(), name: z.string(), minAgeMonths: z.number(), maxAgeMonths: z.number(), centerIds: z.array(z.string().uuid()) });

/**
 * /api/v1/public: no sign-in. Only what the web enquiry form needs (LLD 2.2).
 * Nothing here returns lead data, and the form never says whether a number is already known.
 */
export const publicRoutes: FastifyPluginAsyncZod<PublicRoutesOptions> = async (app, opts) => {
  const { leadService, centerService, programService } = opts;

  app.get('/centers', { schema: { response: { 200: z.array(centerOption) } } }, async () => {
    const page = await centerService.list({ page: 1, limit: 100, status: 'ACTIVE' });
    return page.items.map(({ id, name, address }) => ({ id, name, address }));
  });

  app.get('/programs', { schema: { response: { 200: z.array(programOption) } } }, async () => {
    const page = await programService.list({ page: 1, limit: 100, status: 'ACTIVE' });
    return page.items.map(({ id, name, minAgeMonths, maxAgeMonths, centerIds }) => ({ id, name, minAgeMonths, maxAgeMonths, centerIds }));
  });

  app.post(
    '/enquiries',
    {
      config: { rateLimit: { max: opts.enquiryRateLimitPerMinute, timeWindow: '1 minute', keyGenerator: (request) => request.ip } },
      schema: { body: webEnquiryInput, response: { 202: accepted } },
    },
    async (request, reply) => {
      const { consent: _consent, website, ...input } = request.body;
      // Honeypot: a bot filled the hidden field. Answer the same way, store nothing.
      if (!website) await leadService.captureWeb(input);
      return reply.status(202).send({ message: 'Thank you! Our team will call you soon.' });
    },
  );
};
