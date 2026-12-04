import { Prisma } from '@prisma/client';
import type { DbClient } from '../../lib/prisma.js';
import type { DomainEventType } from '../scheduling/scheduling.types.js';

/**
 * Transactional outbox. Services append an event in the same transaction as the
 * change; Module 7 reads unprocessed rows and sends WhatsApp / in-app messages.
 */
export interface DomainEventRepository {
  append(type: DomainEventType, payload: Record<string, unknown>): Promise<void>;
}

export class PrismaDomainEventRepository implements DomainEventRepository {
  constructor(private readonly db: DbClient) {}

  async append(type: DomainEventType, payload: Record<string, unknown>): Promise<void> {
    await this.db.domainEvent.create({ data: { type, payload: payload as Prisma.InputJsonValue } });
  }
}
