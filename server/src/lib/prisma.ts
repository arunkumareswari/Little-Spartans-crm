import { PrismaClient, Prisma } from '@prisma/client';

export type DbClient = PrismaClient | Prisma.TransactionClient;

/** F-07: a query running longer than this is cancelled by Postgres, so it cannot hold a pooled connection for ever. */
export const DEFAULT_STATEMENT_TIMEOUT_MS = 15_000;

/**
 * Adds `options=-c statement_timeout=<ms>` to a Postgres URL. An `options` parameter already in
 * DATABASE_URL wins, so an operator can change or remove the timeout without a code change.
 */
export function withStatementTimeout(databaseUrl: string, timeoutMs: number = DEFAULT_STATEMENT_TIMEOUT_MS): string {
  const url = new URL(databaseUrl);
  if (url.searchParams.has('options')) return databaseUrl;
  url.searchParams.set('options', `-c statement_timeout=${timeoutMs}`);
  return url.toString();
}

export function createPrismaClient(databaseUrl: string, options: { statementTimeoutMs?: number } = {}): PrismaClient {
  return new PrismaClient({ datasourceUrl: withStatementTimeout(databaseUrl, options.statementTimeoutMs) });
}

/** True when a delete was refused because other rows still point at the record. */
export function isForeignKeyViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && (error.code === 'P2003' || error.code === 'P2014');
}

/** True when Prisma rejected a write because of a unique constraint. */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
