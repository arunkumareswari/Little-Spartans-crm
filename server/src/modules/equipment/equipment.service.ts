import type { ActorContext, Clock } from '../../core/context.js';
import type { StockDetails, StockHistoryEntry } from './equipment.types.js';
import { BusinessRuleError, CodedConflictError, ForbiddenError, NotFoundError } from '../../core/errors.js';
import type { ConfirmedChange } from '../../core/pagination.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import { auditFrom } from '../audit/audit.repository.js';
import type { IdempotencyRequest } from '../../db/idempotency.js';
import type { EquipmentItem, EquipmentRequestType, Quantities, RequestView, StockView } from './equipment.types.js';

export type EquipmentRepos = Pick<Repositories, 'equipment' | 'coaches' | 'centers' | 'audit' | 'events'>;

const ZERO: Quantities = { qtyGood: 0, qtyNeedsMaintenance: 0, qtyDamaged: 0, qtyMissing: 0 };

/** Who is asking: staff see every centre, a coach only the centres they are assigned to. */
export type EquipmentViewer = { all: true } | { all: false; coachId: string; centerIds: string[] };

/**
 * Equipment (EQP-01..04). Master list: Admin. Stock per centre: Admin and Super Coach adjust, a coach only reads their own centres.
 * Requests: a coach raises (E-01), a Super Coach approves or rejects (E-02), an Admin fulfils and the centre stock moves (E-03);
 * only a pending request can be cancelled, and only by the coach who raised it (E-04). Every change is audited.
 */
export class EquipmentService {
  constructor(private readonly deps: { uow: UnitOfWork<EquipmentRepos>; clock: Clock }) {}

  private get repos(): EquipmentRepos {
    return this.deps.uow.repos;
  }

  async viewerOf(actor: ActorContext): Promise<EquipmentViewer> {
    if (actor.role !== 'COACH') return { all: true };
    const coach = await this.repos.coaches.findByUserId(actor.userId);
    if (!coach) throw new ForbiddenError();
    return { all: false, coachId: coach.id, centerIds: await this.repos.equipment.centersOfCoach(coach.id) };
  }

  // ─── master list ────────────────────────────────────────────────

  listItems(status?: 'ACTIVE' | 'INACTIVE'): Promise<EquipmentItem[]> {
    return this.repos.equipment.listItems(status);
  }

  createItem(actor: ActorContext, input: { name: string; category: string; unit: string }): Promise<EquipmentItem> {
    return this.deps.uow.run(async ({ equipment, audit }) => {
      if (await equipment.findItemByName(input.name)) throw new CodedConflictError('ITEM_EXISTS', `"${input.name}" is already in the equipment list.`);
      const created = await equipment.createItem(input, actor.userId);
      await audit.append(auditFrom(actor, { action: 'equipment_item.create', entityType: 'equipment_item', entityId: created.id, after: created }));
      return created;
    });
  }

  updateItem(actor: ActorContext, id: string, changes: Partial<Pick<EquipmentItem, 'name' | 'category' | 'unit' | 'status'>>): Promise<EquipmentItem> {
    return this.deps.uow.run(async ({ equipment, audit }) => {
      const before = await equipment.findItem(id);
      if (!before) throw new NotFoundError('Equipment item', id);
      if (changes.name && changes.name.toLowerCase() !== before.name.toLowerCase() && (await equipment.findItemByName(changes.name))) {
        throw new CodedConflictError('ITEM_EXISTS', `"${changes.name}" is already in the equipment list.`);
      }
      const after = await equipment.updateItem(id, changes);
      await audit.append(auditFrom(actor, { action: 'equipment_item.update', entityType: 'equipment_item', entityId: id, before, after }));
      return after;
    });
  }

  // ─── stock per centre ───────────────────────────────────────────

  async listStock(viewer: EquipmentViewer, centerId?: string): Promise<StockView[]> {
    if (viewer.all) return this.repos.equipment.listStock({ centerId });
    if (centerId && !viewer.centerIds.includes(centerId)) return [];
    return this.repos.equipment.listStock(centerId ? { centerId } : { centerIds: viewer.centerIds });
  }

  /** E-05: sets the counts of one item at one centre. A reason is required and the old and new counts are audited. */
  adjustStock(actor: ActorContext, centerId: string, itemId: string, quantities: Quantities, change: ConfirmedChange & { verified?: boolean | undefined }, details?: StockDetails): Promise<void> {
    return this.deps.uow.run(async ({ equipment, centers, audit }) => {
      const center = await centers.findById(centerId);
      if (!center) throw new NotFoundError('Centre', centerId);
      const item = await equipment.findItem(itemId);
      if (!item) throw new NotFoundError('Equipment item', itemId);
      const before = (await equipment.getStock(centerId, itemId)) ?? ZERO;
      await equipment.setStock(centerId, itemId, quantities, actor.userId, this.deps.clock.now(), change.verified ?? false, details);
      await audit.append(auditFrom(actor, {
        action: 'equipment_stock.update', entityType: 'center', entityId: centerId,
        before: { itemId, ...before }, after: { itemId, ...quantities }, reason: change.reason,
      }));
    });
  }

  history(): Promise<StockHistoryEntry[]> {
    return this.repos.equipment.history();
  }

  /** E-08: a coach confirms the equipment of a centre they are assigned to was checked on site. Every item there gets today's check stamp. */
  async confirmCheck(actor: ActorContext, centerId: string): Promise<{ checked: number }> {
    const viewer = await this.viewerOf(actor);
    if (viewer.all) throw new ForbiddenError(); // only a coach confirms a check; the Admin and Super Coach set counts instead
    return this.deps.uow.run(async ({ equipment, centers, audit }) => {
      if (!viewer.centerIds.includes(centerId)) throw new BusinessRuleError('NOT_YOUR_CENTRE', 'You can only confirm the equipment check of a centre you are assigned to.');
      if (!(await centers.findById(centerId))) throw new NotFoundError('Centre', centerId);
      const at = this.deps.clock.now();
      const itemIds = await equipment.verifyCenter(centerId, actor.userId, at);
      if (itemIds.length === 0) throw new BusinessRuleError('NOTHING_TO_CHECK', 'No equipment is registered for this centre yet.');
      for (const itemId of itemIds) {
        await audit.append(auditFrom(actor, { action: 'equipment_stock.check', entityType: 'center', entityId: centerId, after: { itemId, checkedAt: at.toISOString() } }));
      }
      return { checked: itemIds.length };
    });
  }

  /** E-07: takes an item off one centre's inventory; the old counts stay in the audit log. */
  removeStock(actor: ActorContext, centerId: string, itemId: string, change: ConfirmedChange): Promise<void> {
    return this.deps.uow.run(async ({ equipment, audit }) => {
      const before = await equipment.getStock(centerId, itemId);
      if (!before) throw new NotFoundError('Equipment stock', itemId);
      await equipment.removeStock(centerId, itemId);
      await audit.append(auditFrom(actor, { action: 'equipment_stock.remove', entityType: 'center', entityId: centerId, before: { itemId, ...before }, reason: change.reason }));
    });
  }

  // ─── requests ───────────────────────────────────────────────────

  async listRequests(viewer: EquipmentViewer, filter: { centerId?: string | undefined; status?: RequestView['status'] | undefined }): Promise<RequestView[]> {
    return this.repos.equipment.listRequests({ ...filter, ...(viewer.all ? {} : { coachId: viewer.coachId }) });
  }

  /** E-01: a coach asks for equipment for a centre they are assigned to. */
  async raise(actor: ActorContext, input: { centerId: string; itemId: string; type: EquipmentRequestType; qty: number; notes?: string | null | undefined }, idempotency?: IdempotencyRequest): Promise<string> {
    const viewer = await this.viewerOf(actor);
    if (viewer.all) throw new ForbiddenError(); // only a coach raises requests
    return this.deps.uow.run(async ({ equipment, centers, events, audit }) => {
      if (!viewer.centerIds.includes(input.centerId)) {
        throw new BusinessRuleError('NOT_YOUR_CENTRE', 'You can only ask for equipment for a centre you are assigned to.');
      }
      const center = await centers.findById(input.centerId);
      if (!center) throw new NotFoundError('Centre', input.centerId);
      const item = await equipment.findItem(input.itemId);
      if (!item || item.status !== 'ACTIVE') throw new BusinessRuleError('ITEM_NOT_AVAILABLE', 'That item is not in the active equipment list.');
      const id = await equipment.createRequest({ centerId: input.centerId, coachId: viewer.coachId, itemId: input.itemId, type: input.type, qty: input.qty, notes: input.notes?.trim() || null });
      await events.append('EQUIPMENT_REQUESTED', { requestId: id, centerId: input.centerId, itemId: input.itemId, type: input.type, qty: input.qty });
      await audit.append(auditFrom(actor, { action: 'equipment_request.create', entityType: 'equipment_request', entityId: id,
        // R2-06: the coach's free-text notes stay out of the audit log.
        after: { centerId: input.centerId, itemId: input.itemId, type: input.type, qty: input.qty, notesGiven: Boolean(input.notes?.trim()) } }));
      return id;
    }, idempotency);
  }

  /** E-02: a Super Coach approves (the quantity may change) or rejects (with a reason). */
  review(actor: ActorContext, id: string, decision: { decision: 'APPROVE' | 'REJECT'; approvedQty?: number | undefined; note?: string | undefined }): Promise<void> {
    return this.deps.uow.run(async ({ equipment, events, audit }) => {
      const request = await equipment.findRequest(id);
      if (!request) throw new NotFoundError('Equipment request', id);
      if (request.status !== 'PENDING_REVIEW') throw new CodedConflictError('REQUEST_NOT_PENDING', 'This request has already been reviewed or closed.');
      const approve = decision.decision === 'APPROVE';
      if (!approve && !decision.note?.trim()) throw new BusinessRuleError('REASON_REQUIRED', 'Say why the request is rejected.');
      const approvedQty = approve ? (decision.approvedQty ?? request.qty) : null;
      const moved = await equipment.transition(id, 'PENDING_REVIEW', {
        status: approve ? 'APPROVED' : 'REJECTED', approvedQty, reviewedBy: actor.userId, reviewedAt: this.deps.clock.now(), reviewNote: decision.note?.trim() || null,
      });
      if (!moved) throw new CodedConflictError('REQUEST_NOT_PENDING', 'This request has already been reviewed or closed.');
      await events.append('EQUIPMENT_REVIEWED', { requestId: id, coachId: request.coachId, approved: approve, approvedQty });
      await audit.append(auditFrom(actor, {
        action: approve ? 'equipment_request.approve' : 'equipment_request.reject', entityType: 'equipment_request', entityId: id,
        before: { status: request.status, qty: request.qty }, after: { status: approve ? 'APPROVED' : 'REJECTED', approvedQty }, reason: decision.note ?? null,
      }));
    });
  }

  /**
   * E-03: an Admin marks an approved request fulfilled and the centre stock moves: the approved quantity is added as good,
   * and for a replacement, damaged or missing request the same number leaves the damaged or missing count.
   */
  fulfil(actor: ActorContext, id: string): Promise<void> {
    return this.deps.uow.run(async ({ equipment, events, audit }) => {
      const request = await equipment.findRequest(id);
      if (!request) throw new NotFoundError('Equipment request', id);
      if (request.status !== 'APPROVED' || request.approvedQty === null) throw new CodedConflictError('REQUEST_NOT_APPROVED', 'Only an approved request can be fulfilled.');
      const moved = await equipment.transition(id, 'APPROVED', { status: 'FULFILLED', fulfilledBy: actor.userId, fulfilledAt: this.deps.clock.now() });
      if (!moved) throw new CodedConflictError('REQUEST_NOT_APPROVED', 'Only an approved request can be fulfilled.');
      const qty = request.approvedQty;
      const before = (await equipment.getStock(request.centerId, request.itemId)) ?? ZERO;
      const after: Quantities = {
        ...before,
        qtyGood: before.qtyGood + qty,
        qtyDamaged: request.type === 'REPLACEMENT' || request.type === 'DAMAGED' ? Math.max(0, before.qtyDamaged - qty) : before.qtyDamaged,
        qtyMissing: request.type === 'MISSING' ? Math.max(0, before.qtyMissing - qty) : before.qtyMissing,
      };
      await equipment.setStock(request.centerId, request.itemId, after, actor.userId, this.deps.clock.now(), false);
      await events.append('EQUIPMENT_FULFILLED', { requestId: id, coachId: request.coachId, centerId: request.centerId, itemId: request.itemId, qty });
      await audit.append(auditFrom(actor, {
        action: 'equipment_request.fulfil', entityType: 'equipment_request', entityId: id,
        before: { status: request.status, stock: before }, after: { status: 'FULFILLED', stock: after },
      }));
    });
  }

  /** E-04: the coach who raised a request can withdraw it while it is pending. */
  async cancel(actor: ActorContext, id: string): Promise<void> {
    const viewer = await this.viewerOf(actor);
    return this.deps.uow.run(async ({ equipment, audit }) => {
      const request = await equipment.findRequest(id);
      if (!request) throw new NotFoundError('Equipment request', id);
      if (viewer.all || request.coachId !== viewer.coachId) throw new ForbiddenError();
      const moved = await equipment.transition(id, 'PENDING_REVIEW', { status: 'CANCELLED' });
      if (!moved) throw new CodedConflictError('REQUEST_NOT_PENDING', 'Only a pending request can be cancelled.');
      await audit.append(auditFrom(actor, { action: 'equipment_request.cancel', entityType: 'equipment_request', entityId: id, before: { status: request.status }, after: { status: 'CANCELLED' } }));
    });
  }
}
