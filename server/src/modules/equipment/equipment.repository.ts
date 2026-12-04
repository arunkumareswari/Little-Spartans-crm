import type { Prisma } from '@prisma/client';
import type { DbClient } from '../../lib/prisma.js';
import type { EquipmentItem, EquipmentRequestStatus, NewRequest, Quantities, RequestFilter, RequestRecord, RequestView, StockView } from './equipment.types.js';

/** Persistence of equipment (items, stock per centre, requests). Services depend on this interface, not on Prisma. */
export interface EquipmentRepository {
  listItems(status?: 'ACTIVE' | 'INACTIVE'): Promise<EquipmentItem[]>;
  findItem(id: string): Promise<EquipmentItem | null>;
  findItemByName(name: string): Promise<EquipmentItem | null>;
  createItem(input: { name: string; category: string; unit: string }, by: string): Promise<EquipmentItem>;
  updateItem(id: string, changes: Partial<Pick<EquipmentItem, 'name' | 'category' | 'unit' | 'status'>>): Promise<EquipmentItem>;

  listStock(filter: { centerId?: string | undefined; centerIds?: string[] | undefined }): Promise<StockView[]>;
  getStock(centerId: string, itemId: string): Promise<Quantities | null>;
  setStock(centerId: string, itemId: string, quantities: Quantities, by: string, at: Date, verified: boolean): Promise<void>;

  /** Centres where the coach has (or had) a live assignment: the places they may request equipment for. */
  centersOfCoach(coachId: string): Promise<string[]>;

  createRequest(input: NewRequest): Promise<string>;
  findRequest(id: string): Promise<RequestRecord | null>;
  listRequests(filter: RequestFilter): Promise<RequestView[]>;
  /** Moves a request from `from` to a new state; false when someone else already moved it. */
  transition(id: string, from: EquipmentRequestStatus, patch: Prisma.EquipmentRequestUncheckedUpdateManyInput): Promise<boolean>;
}

const itemSelect = { id: true, name: true, category: true, unit: true, status: true } as const satisfies Prisma.EquipmentItemSelect;

const requestSelect = {
  id: true, type: true, qty: true, approvedQty: true, notes: true, status: true, reviewNote: true, createdAt: true, reviewedAt: true, fulfilledAt: true,
  item: { select: { id: true, name: true, category: true } },
  center: { select: { id: true, name: true } },
  coach: { select: { id: true, code: true, user: { select: { fullName: true } } } },
} as const satisfies Prisma.EquipmentRequestSelect;

export class PrismaEquipmentRepository implements EquipmentRepository {
  constructor(private readonly db: DbClient) {}

  listItems(status?: 'ACTIVE' | 'INACTIVE'): Promise<EquipmentItem[]> {
    return this.db.equipmentItem.findMany({ where: status ? { status } : {}, select: itemSelect, orderBy: [{ category: 'asc' }, { name: 'asc' }] });
  }
  findItem(id: string): Promise<EquipmentItem | null> {
    return this.db.equipmentItem.findUnique({ where: { id }, select: itemSelect });
  }
  findItemByName(name: string): Promise<EquipmentItem | null> {
    return this.db.equipmentItem.findFirst({ where: { name: { equals: name, mode: 'insensitive' } }, select: itemSelect });
  }
  createItem(input: { name: string; category: string; unit: string }, by: string): Promise<EquipmentItem> {
    return this.db.equipmentItem.create({ data: { ...input, createdBy: by }, select: itemSelect });
  }
  updateItem(id: string, changes: Partial<Pick<EquipmentItem, 'name' | 'category' | 'unit' | 'status'>>): Promise<EquipmentItem> {
    return this.db.equipmentItem.update({ where: { id }, data: changes, select: itemSelect });
  }

  async listStock({ centerId, centerIds }: { centerId?: string | undefined; centerIds?: string[] | undefined }): Promise<StockView[]> {
    const rows = await this.db.centerEquipment.findMany({
      where: { ...(centerId ? { centerId } : {}), ...(centerIds ? { centerId: { in: centerIds } } : {}) },
      select: {
        qtyGood: true, qtyNeedsMaintenance: true, qtyDamaged: true, qtyMissing: true, lastVerifiedAt: true, updatedAt: true,
        center: { select: { id: true, name: true } },
        item: { select: { id: true, name: true, category: true, unit: true } },
      },
      orderBy: [{ center: { name: 'asc' } }, { item: { name: 'asc' } }],
    });
    return rows;
  }

  async getStock(centerId: string, itemId: string): Promise<Quantities | null> {
    return this.db.centerEquipment.findUnique({
      where: { centerId_itemId: { centerId, itemId } },
      select: { qtyGood: true, qtyNeedsMaintenance: true, qtyDamaged: true, qtyMissing: true },
    });
  }

  async setStock(centerId: string, itemId: string, q: Quantities, by: string, at: Date, verified: boolean): Promise<void> {
    await this.db.centerEquipment.upsert({
      where: { centerId_itemId: { centerId, itemId } },
      create: { centerId, itemId, ...q, updatedBy: by, ...(verified ? { lastVerifiedAt: at } : {}) },
      update: { ...q, updatedBy: by, ...(verified ? { lastVerifiedAt: at } : {}) },
    });
  }

  async centersOfCoach(coachId: string): Promise<string[]> {
    const rows = await this.db.coachAssignment.findMany({
      where: { coachId, status: 'ACTIVE' },
      select: { session: { select: { batch: { select: { centerId: true } } } } },
    });
    return [...new Set(rows.map((r) => r.session.batch.centerId))];
  }

  async createRequest(input: NewRequest): Promise<string> {
    const row = await this.db.equipmentRequest.create({ data: input, select: { id: true } });
    return row.id;
  }

  findRequest(id: string): Promise<RequestRecord | null> {
    return this.db.equipmentRequest.findUnique({ where: { id }, select: { id: true, centerId: true, coachId: true, itemId: true, type: true, qty: true, approvedQty: true, status: true } });
  }

  async listRequests({ centerId, coachId, status }: RequestFilter): Promise<RequestView[]> {
    const rows = await this.db.equipmentRequest.findMany({
      where: { ...(centerId ? { centerId } : {}), ...(coachId ? { coachId } : {}), ...(status ? { status } : {}) },
      select: requestSelect,
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    return rows.map(({ coach, ...r }) => ({ ...r, coach: { id: coach.id, code: coach.code, name: coach.user.fullName } }));
  }

  async transition(id: string, from: EquipmentRequestStatus, patch: Prisma.EquipmentRequestUncheckedUpdateManyInput): Promise<boolean> {
    const res = await this.db.equipmentRequest.updateMany({ where: { id, status: from }, data: patch });
    return res.count === 1;
  }
}
