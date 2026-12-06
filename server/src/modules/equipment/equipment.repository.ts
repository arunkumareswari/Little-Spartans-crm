import type { Prisma } from '@prisma/client';
import type { DbClient } from '../../lib/prisma.js';
import type { EquipmentItem, EquipmentRequestStatus, NewRequest, Quantities, RequestFilter, RequestRecord, RequestView, StockView } from './equipment.types.js';

/** Persistence of equipment (items, stock per centre, requests). Services depend on this interface, not on Prisma. */
import { dateToIso, isoToDate } from '../../lib/time-ist.js';
import type { StockDetails, StockHistoryEntry } from './equipment.types.js';

export interface EquipmentRepository {
  listItems(status?: 'ACTIVE' | 'INACTIVE'): Promise<EquipmentItem[]>;
  findItem(id: string): Promise<EquipmentItem | null>;
  findItemByName(name: string): Promise<EquipmentItem | null>;
  createItem(input: { name: string; category: string; unit: string }, by: string): Promise<EquipmentItem>;
  updateItem(id: string, changes: Partial<Pick<EquipmentItem, 'name' | 'category' | 'unit' | 'status'>>): Promise<EquipmentItem>;

  listStock(filter: { centerId?: string | undefined; centerIds?: string[] | undefined }): Promise<StockView[]>;
  getStock(centerId: string, itemId: string): Promise<Quantities | null>;
  setStock(centerId: string, itemId: string, quantities: Quantities, by: string, at: Date, verified: boolean, details?: StockDetails): Promise<void>;
  removeStock(centerId: string, itemId: string): Promise<void>;
  /** Stamps every item stocked at the centre as checked by `by` at `at`; returns their ids. */
  verifyCenter(centerId: string, by: string, at: Date): Promise<string[]>;
  /** Stock changes, newest first, from the audit log. */
  history(): Promise<StockHistoryEntry[]>;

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
        qtyGood: true, qtyNeedsMaintenance: true, qtyDamaged: true, qtyMissing: true, lastVerifiedAt: true, updatedAt: true, updatedBy: true, purchaseDate: true, remarks: true, imageUrl: true,
        center: { select: { id: true, name: true } },
        item: { select: { id: true, name: true, category: true, unit: true } },
      },
      orderBy: [{ center: { name: 'asc' } }, { item: { name: 'asc' } }],
    });
    const names = await this.userNames(rows.map((r) => r.updatedBy));
    return rows.map(({ updatedBy, purchaseDate, ...r }) => ({ ...r, purchaseDate: purchaseDate ? dateToIso(purchaseDate) : null, updatedByName: updatedBy ? names.get(updatedBy) ?? null : null }));
  }

  private async userNames(ids: Array<string | null>): Promise<Map<string, string>> {
    const users = await this.db.user.findMany({ where: { id: { in: [...new Set(ids.filter((id): id is string => Boolean(id)))] } }, select: { id: true, fullName: true } });
    return new Map(users.map((u) => [u.id, u.fullName]));
  }

  async verifyCenter(centerId: string, by: string, at: Date): Promise<string[]> {
    const rows = await this.db.centerEquipment.findMany({ where: { centerId }, select: { itemId: true } });
    await this.db.centerEquipment.updateMany({ where: { centerId }, data: { lastVerifiedAt: at, updatedBy: by } });
    return rows.map((r) => r.itemId);
  }

  async removeStock(centerId: string, itemId: string): Promise<void> {
    await this.db.centerEquipment.delete({ where: { centerId_itemId: { centerId, itemId } } });
  }

  async history(): Promise<StockHistoryEntry[]> {
    const rows = await this.db.auditLog.findMany({
      where: { action: { in: ['equipment_stock.update', 'equipment_stock.remove', 'equipment_stock.check'] }, entityType: 'center' },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const itemOf = (r: (typeof rows)[number]) => ((r.after ?? r.before) as { itemId?: string } | null)?.itemId ?? '';
    const [centers, items, users] = await Promise.all([
      this.db.center.findMany({ select: { id: true, name: true } }),
      this.db.equipmentItem.findMany({ select: { id: true, name: true } }),
      this.userNames(rows.map((r) => r.actorUserId)),
    ]);
    return rows.flatMap((r) => {
      const center = centers.find((c) => c.id === r.entityId);
      const item = items.find((i) => i.id === itemOf(r));
      if (!center || !item) return [];
      return [{ id: r.id, at: r.createdAt, action: r.action, userName: r.actorUserId ? users.get(r.actorUserId) ?? null : null, userRole: r.actorRole, reason: r.reason, center, item }];
    });
  }

  async getStock(centerId: string, itemId: string): Promise<Quantities | null> {
    return this.db.centerEquipment.findUnique({
      where: { centerId_itemId: { centerId, itemId } },
      select: { qtyGood: true, qtyNeedsMaintenance: true, qtyDamaged: true, qtyMissing: true },
    });
  }

  async setStock(centerId: string, itemId: string, q: Quantities, by: string, at: Date, verified: boolean, d: StockDetails = {}): Promise<void> {
    // Details left out are kept as they are.
    const details = {
      ...(d.purchaseDate !== undefined ? { purchaseDate: d.purchaseDate ? isoToDate(d.purchaseDate) : null } : {}),
      ...(d.remarks !== undefined ? { remarks: d.remarks } : {}),
      ...(d.imageUrl !== undefined ? { imageUrl: d.imageUrl } : {}),
    };
    await this.db.centerEquipment.upsert({
      where: { centerId_itemId: { centerId, itemId } },
      create: { centerId, itemId, ...q, ...details, updatedBy: by, ...(verified ? { lastVerifiedAt: at } : {}) },
      update: { ...q, ...details, updatedBy: by, ...(verified ? { lastVerifiedAt: at } : {}) },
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
