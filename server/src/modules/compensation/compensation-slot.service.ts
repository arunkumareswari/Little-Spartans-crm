import type { IdempotencyRequest } from '../../db/idempotency.js';
import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, CodedConflictError, NotFoundError } from '../../core/errors.js';
import type { ConfirmedChange } from '../../core/pagination.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import { todayIst } from '../../lib/time-ist.js';
import { auditFrom } from '../audit/audit.repository.js';
import { ageInMonths, inAgeBand } from '../kids/age.js';
import type { NewSlot, SlotView } from './compensation-slot.repository.js';

export type SlotRepos = Pick<Repositories, 'locks' | 'compensationSlots' | 'compensation' | 'centers' | 'audit' | 'events'>;

const LEAD_HOURS = 24;
const startOf = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`);

/**
 * Make-up slots created by the Admin (owner decision, 2026-12-04), next to booking into a regular class.
 *  CP-08 A slot starts in the future, ends after it starts, at an active centre.
 *  CP-09 Placing a kid spends the credit that expires first and is valid on the slot date, at least 24 hours ahead,
 *        for a program that fits the kid's age, while a seat is free; once per kid per slot (BR-16..18).
 *  CP-10 Cancelling a slot that has not started returns the credits to its kids.
 */
export class CompensationSlotService {
  constructor(private readonly deps: { uow: UnitOfWork<SlotRepos>; clock: Clock }) {}

  list(): Promise<SlotView[]> {
    return this.deps.uow.repos.compensationSlots.list();
  }

  create(actor: ActorContext, slot: NewSlot, idempotency?: IdempotencyRequest): Promise<{ id: string }> {
    if (slot.endTime <= slot.startTime) throw new BusinessRuleError('INVALID_TIME', 'The slot must end after it starts.');
    if (startOf(slot.date, slot.startTime) <= this.deps.clock.now()) throw new BusinessRuleError('SLOT_IN_PAST', 'A slot must start in the future.');
    return this.deps.uow.run(async ({ compensationSlots, centers, audit }) => {
      const center = await centers.findById(slot.centerId);
      if (!center || center.status !== 'ACTIVE') throw new BusinessRuleError('CENTER_NOT_ACTIVE', 'Choose an active centre.');
      const id = await compensationSlots.create(slot, actor.userId);
      await audit.append(auditFrom(actor, { action: 'compensation.slot_create', entityType: 'compensation_slot', entityId: id, after: { ...slot } }));
      return { id };
    }, idempotency);
  }

  allocate(actor: ActorContext, slotId: string, childId: string, note?: string): Promise<{ id: string }> {
    return this.deps.uow.run(async ({ locks, compensationSlots, compensation, audit, events }) => {
      await locks.compensationSlot(slotId); // CC-01: the seat count below sees every committed booking
      const slot = await compensationSlots.find(slotId);
      if (!slot) throw new NotFoundError('Compensation slot', slotId);
      const kid = await compensation.child(childId);
      if (!kid) throw new NotFoundError('Kid', childId);
      const now = this.deps.clock.now();
      if (startOf(slot.date, slot.startTime).getTime() < now.getTime() + LEAD_HOURS * 3_600_000) throw new BusinessRuleError('TOO_SOON', 'A make-up must start at least 24 hours from now.');
      if (!inAgeBand(ageInMonths(kid.dob, slot.date), slot.program)) throw new BusinessRuleError('AGE_BAND_MISMATCH', "The slot's program is not for this kid's age.");
      if (slot.children.some((c) => c.childId === childId)) throw new CodedConflictError('ALREADY_BOOKED', 'This kid is already in that slot.');
      if (slot.children.length >= slot.capacity) throw new BusinessRuleError('SESSION_FULL', 'That slot is full.');
      const credit = (await compensation.spendable(childId, todayIst(now))).find((c) => c.expiresOn >= slot.date);
      if (!credit) throw new BusinessRuleError('NO_CREDIT', 'This kid has no compensation credit that is valid on that date.');
      if (!(await compensation.setCreditStatus(credit.id, ['AVAILABLE'], 'USED'))) throw new CodedConflictError('CREDIT_TAKEN', 'That credit was just used. Try again.');
      const id = await compensationSlots.book({ slotId, creditId: credit.id, childId, note: note?.trim() || null, by: actor.userId });
      await audit.append(auditFrom(actor, { action: 'compensation.assign', entityType: 'compensation_slot_booking', entityId: id, after: { slotId, childId, creditId: credit.id } }));
      await events.append('COMP_CONFIRMED', { bookingId: id, childId, slotId });
      return { id };
    });
  }

  cancel(actor: ActorContext, slotId: string, change: ConfirmedChange): Promise<{ released: number }> {
    return this.deps.uow.run(async ({ compensationSlots, compensation, audit, events }) => {
      const slot = await compensationSlots.find(slotId);
      if (!slot) throw new NotFoundError('Compensation slot', slotId);
      const now = this.deps.clock.now();
      if (startOf(slot.date, slot.startTime) <= now) throw new BusinessRuleError('SESSION_STARTED', 'That slot has already started.');
      const credits = await compensationSlots.cancel(slotId, now);
      for (const id of credits) await compensation.setCreditStatus(id, ['USED'], 'AVAILABLE');
      await audit.append(auditFrom(actor, { action: 'compensation.slot_cancel', entityType: 'compensation_slot', entityId: slotId, before: { kids: credits.length }, reason: change.reason }));
      if (credits.length) await events.append('COMP_CANCELLED', { slotId, count: credits.length });
      return { released: credits.length };
    });
  }
}
