import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { BusinessRuleError, CodedConflictError } from '../core/errors.js';

/**
 * F-11: a create request that carries an Idempotency-Key. The unit of work claims the key as the first
 * statement of the create's transaction and stores the result in the same transaction, so:
 * - two identical requests running at the same time: the second waits on the key's unique index until the
 *   first commits, then returns the first result instead of creating again;
 * - the first rolls back (a business rule refused it): nothing is stored and a retry runs normally;
 * - the same key with another request: 422 IDEMPOTENCY_KEY_REUSED.
 */
export interface IdempotencyRequest {
  key: string;
  userId: string;
  requestHash: string;
  /** The HTTP status the route answers a successful create with. */
  status: number;
}

export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_.:-]{8,128}$/;
export const IDEMPOTENCY_RETENTION_HOURS = 48;

/** Same JSON whatever the key order, so the hash only changes when the request does. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, canonical((value as Record<string, unknown>)[k])]));
  }
  return value;
}

export function hashRequest(parts: { method: string; route: string; params: unknown; body: unknown }): string {
  return createHash('sha256').update(JSON.stringify(canonical(parts))).digest('hex');
}

/**
 * Runs `work` inside `tx` once per (key, user). Returns the stored result on a replay. The result must be
 * plain JSON (ids, strings, numbers): it is stored and returned as JSON.
 */
export async function runIdempotent<T>(tx: Prisma.TransactionClient, request: IdempotencyRequest, work: () => Promise<T>): Promise<T> {
  // INSERT ... ON CONFLICT DO NOTHING: blocks while another transaction holds the same key, then skips.
  const { count } = await tx.idempotencyKey.createMany({ data: [{ key: request.key, userId: request.userId, requestHash: request.requestHash }], skipDuplicates: true });
  if (count === 0) {
    const stored = await tx.idempotencyKey.findUniqueOrThrow({ where: { key_userId: { key: request.key, userId: request.userId } } });
    if (stored.requestHash !== request.requestHash) {
      throw new BusinessRuleError('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used for a different request. Send a new key.');
    }
    if (stored.responseStatus === null) throw new CodedConflictError('IDEMPOTENCY_IN_PROGRESS', 'This request is still being processed. Try again shortly.');
    return stored.responseBody as T;
  }
  const result = await work();
  await tx.idempotencyKey.update({
    where: { key_userId: { key: request.key, userId: request.userId } },
    data: { responseStatus: request.status, responseBody: (result ?? null) as Prisma.InputJsonValue },
  });
  return result;
}

/** Nightly: deletes keys older than 48 hours. Safe to run any number of times. */
export async function purgeIdempotencyKeys(prisma: Pick<PrismaClient, 'idempotencyKey'>, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - IDEMPOTENCY_RETENTION_HOURS * 3600_000);
  const { count } = await prisma.idempotencyKey.deleteMany({ where: { createdAt: { lt: cutoff } } });
  return count;
}
