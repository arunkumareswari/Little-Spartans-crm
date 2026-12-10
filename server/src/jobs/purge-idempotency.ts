/**
 * Nightly job (F-11): deletes Idempotency-Key rows older than 48 hours. A client retries a create within
 * minutes, so after two days a key protects nothing and only keeps the table growing.
 * Run: `npm run job:purge-idempotency`. Safe to run any number of times.
 */
import { loadConfig } from '../config/env.js';
import { systemClock } from '../core/context.js';
import { purgeIdempotencyKeys } from '../db/idempotency.js';
import { createPrismaClient } from '../lib/prisma.js';

const config = loadConfig();
const prisma = createPrismaClient(config.databaseUrl);

try {
  const deleted = await purgeIdempotencyKeys(prisma, systemClock.now());
  console.log(`Idempotency cleanup: deleted ${deleted} key(s) older than 48 hours`);
} finally {
  await prisma.$disconnect();
}
