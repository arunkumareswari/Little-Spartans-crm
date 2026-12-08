import type { DbClient } from '../lib/prisma.js';

/**
 * Row locks for check-then-insert writes (concurrency rule CC-01).
 * Call inside a UnitOfWork transaction before counting seats or looking for clashes:
 * a second transaction on the same row waits until the first commits, then sees its rows
 * (READ COMMITTED re-reads after the lock). Lock several rows of one kind in id order so
 * two writers never wait on each other.
 */
export interface RowLockRepository {
  batch(id: string): Promise<void>;
  child(id: string): Promise<void>;
  compensationSlot(id: string): Promise<void>;
  coaches(ids: string[]): Promise<void>;
}

export class PrismaRowLockRepository implements RowLockRepository {
  constructor(private readonly db: DbClient) {}

  async batch(id: string): Promise<void> {
    await this.db.$queryRaw`SELECT 1 FROM batches WHERE id = ${id}::uuid FOR UPDATE`;
  }

  async child(id: string): Promise<void> {
    await this.db.$queryRaw`SELECT 1 FROM children WHERE id = ${id}::uuid FOR UPDATE`;
  }

  async compensationSlot(id: string): Promise<void> {
    await this.db.$queryRaw`SELECT 1 FROM compensation_slots WHERE id = ${id}::uuid FOR UPDATE`;
  }

  async coaches(ids: string[]): Promise<void> {
    for (const id of [...new Set(ids)].sort()) {
      await this.db.$queryRaw`SELECT 1 FROM coaches WHERE id = ${id}::uuid FOR UPDATE`;
    }
  }
}
