/**
 * Nightly job (F-10): deletes sign-in sessions and one-time tokens that expired, or were revoked
 * or used, more than 30 days ago, so the tables do not grow for ever. Active rows are never touched.
 * Run: `npm run job:purge-auth`. Safe to run any number of times.
 */
import { loadConfig } from '../config/env.js';
import { systemClock } from '../core/context.js';
import { createPrismaClient } from '../lib/prisma.js';
import { PrismaAuthCleanupRepository, purgeEndedAuthRows } from '../modules/identity/auth-cleanup.js';

const config = loadConfig();
const prisma = createPrismaClient(config.databaseUrl);

try {
  const { sessions, tokens } = await purgeEndedAuthRows(new PrismaAuthCleanupRepository(prisma), systemClock);
  console.log(`Auth cleanup: deleted ${sessions} session(s) and ${tokens} token(s) that ended over 30 days ago`);
} finally {
  await prisma.$disconnect();
}
