import { afterAll, describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { createPrismaClient } from '../src/lib/prisma.js';

// F-07: Postgres cancels a statement that runs past statement_timeout, and the pool keeps working afterwards.
const clients: PrismaClient[] = [];
const databaseUrl = () => process.env.TEST_DATABASE_URL ?? 'postgresql://postgres@localhost:5432/ls_test?schema=public';
afterAll(async () => { await Promise.all(clients.map((c) => c.$disconnect())); });

describe('database statement timeout (F-07)', () => {
  it('sets a 15 s statement_timeout on every pooled connection by default', async () => {
    const prisma = createPrismaClient(databaseUrl());
    clients.push(prisma);
    const rows = await prisma.$queryRaw<{ statement_timeout: string }[]>`SHOW statement_timeout`;
    expect(rows[0]?.statement_timeout).toBe('15s');
  });

  it('cancels a query that runs too long, and the pool recovers for the next queries', async () => {
    const prisma = createPrismaClient(databaseUrl(), { statementTimeoutMs: 200 });
    clients.push(prisma);
    // More slow queries than the pool has connections: each one is cancelled, none hangs.
    const slow = await Promise.allSettled(Array.from({ length: 12 }, () => prisma.$queryRaw`SELECT pg_sleep(2)`));
    expect(slow.every((r) => r.status === 'rejected')).toBe(true);
    expect(String((slow[0] as PromiseRejectedResult).reason)).toMatch(/statement timeout/i);

    const started = Date.now();
    const ok = await Promise.all(Array.from({ length: 12 }, () => prisma.$queryRaw<{ one: number }[]>`SELECT 1 AS one`));
    expect(ok.every((r) => r[0]?.one === 1)).toBe(true);
    expect(Date.now() - started).toBeLessThan(2_000);
  });
});
