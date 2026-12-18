/**
 * Daily job (plan S-26): extend every active batch's sessions to the 56-day horizon.
 * Run: `npm run job:sessions`. Module 7 schedules it with pg-boss; until then run it from cron.
 * Safe to run any number of times.
 */
import { loadConfig } from '../config/env.js';
import { systemClock } from '../core/context.js';
import { PrismaUnitOfWork } from '../db/unit-of-work.js';
import { createPrismaClient } from '../lib/prisma.js';
import { PrismaLeaveRepository } from '../modules/leave/leave.repository.js';
import { SessionGenerator } from '../modules/scheduling/session-generator.js';

const config = loadConfig();
const prisma = createPrismaClient(config.databaseUrl);

try {
  const result = await new SessionGenerator(systemClock, new PrismaLeaveRepository(prisma)).extendAll(new PrismaUnitOfWork(prisma));
  console.log(`Sessions: checked ${result.batches} active batches, created ${result.created} sessions`);
} finally {
  await prisma.$disconnect();
}
