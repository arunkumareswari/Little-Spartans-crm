/**
 * Nightly job (rule L-06 / BR-02, PLAT-04): open leads with no response for 30 days become Lost.
 * Run: `npm run job:leads`. Module 7 schedules it with pg-boss; until then run it from cron.
 * Safe to run any number of times.
 */
import { loadConfig } from '../config/env.js';
import { systemClock } from '../core/context.js';
import { PrismaUnitOfWork } from '../db/unit-of-work.js';
import { createPrismaClient } from '../lib/prisma.js';
import { LeadAgeingService } from '../modules/leads/lead-ageing.service.js';

const config = loadConfig();
const prisma = createPrismaClient(config.databaseUrl);

try {
  const marked = await new LeadAgeingService(new PrismaUnitOfWork(prisma), systemClock).markLost();
  console.log(`Leads: marked ${marked} lead(s) as lost (no response for 30 days)`);
} finally {
  await prisma.$disconnect();
}
