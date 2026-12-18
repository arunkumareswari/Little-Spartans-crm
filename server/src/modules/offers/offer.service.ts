import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, ConflictError, NotFoundError } from '../../core/errors.js';
import type { ConfirmedChange } from '../../core/pagination.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { addDays, istDateTimeToUtc, todayIst } from '../../lib/time-ist.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { Offer, OfferInput, OfferRepository, OfferStats } from './offer.repository.js';

type OfferRepos = { offers: OfferRepository; audit: AuditRepository };

export type OfferState = 'UPCOMING' | 'RUNNING' | 'ENDED' | 'ARCHIVED';
export type OfferView = Offer & { state: OfferState };

/** The price after an offer: a percentage or a flat amount off, never below zero. */
export function discountedPriceInr(offer: Pick<Offer, 'discountType' | 'discountValue'>, priceInr: number): number {
  const off = offer.discountType === 'PERCENT' ? Math.round((priceInr * offer.discountValue) / 100) : offer.discountValue;
  return Math.max(0, priceInr - off);
}

/** Offers (festival and referral discounts). They point at plans and never change a plan price. */
export class OfferService {
  constructor(
    private readonly uow: UnitOfWork<OfferRepos>,
    private readonly clock: Clock,
  ) {}

  private view(offer: Offer): OfferView {
    const today = todayIst(this.clock.now());
    const state: OfferState =
      offer.status === 'INACTIVE' ? 'ARCHIVED' : offer.startsOn > today ? 'UPCOMING' : offer.endsOn && offer.endsOn < today ? 'ENDED' : 'RUNNING';
    return { ...offer, state };
  }

  async list(status?: 'ACTIVE' | 'INACTIVE'): Promise<OfferView[]> {
    return (await this.uow.repos.offers.list(status)).map((o) => this.view(o));
  }

  /**
   * Per offer: enquiries while it ran (until today for one still running) and the kids enrolled with it (paid with it).
   * An upcoming offer has had no days yet.
   */
  async stats(): Promise<OfferStats[]> {
    const today = todayIst(this.clock.now());
    const offers = await this.uow.repos.offers.list();
    return Promise.all(offers.map((o) => {
      const last = o.endsOn && o.endsOn < today ? o.endsOn : today;
      const from = istDateTimeToUtc(o.startsOn, '00:00');
      const to = last < o.startsOn ? from : istDateTimeToUtc(addDays(last, 1), '00:00');
      return this.uow.repos.offers.stats(o.id, from, to);
    }));
  }

  async get(id: string): Promise<OfferView> {
    const offer = await this.uow.repos.offers.findById(id);
    if (!offer) throw new NotFoundError('Offer', id);
    return this.view(offer);
  }

  create(actor: ActorContext, input: OfferInput): Promise<OfferView> {
    return this.uow.run(async ({ offers, audit }) => {
      const clean = this.normalise(input);
      await this.checkRules(offers, clean);
      await this.assertUnique(offers, clean.name, clean.promoCode, undefined);
      const created = await offers.create(clean, actor.userId);
      await audit.append(auditFrom(actor, { action: 'offer.create', entityType: 'offer', entityId: created.id, after: created }));
      return this.view(created);
    });
  }

  update(actor: ActorContext, id: string, input: Partial<OfferInput>, change: Partial<ConfirmedChange>): Promise<OfferView> {
    return this.uow.run(async ({ offers, audit }) => {
      const before = await offers.findById(id);
      if (!before) throw new NotFoundError('Offer', id);
      const merged = this.normalise({ ...before, ...input });
      await this.checkRules(offers, merged);
      await this.assertUnique(offers, merged.name, merged.promoCode, id);
      const moneyChanged = (input.discountType !== undefined && input.discountType !== before.discountType) || (input.discountValue !== undefined && input.discountValue !== before.discountValue);
      if (moneyChanged && (!change.confirm || !change.reason)) {
        throw new BusinessRuleError('REASON_REQUIRED', 'Changing the discount needs a reason, so it is on record.');
      }
      const after = await offers.update(id, { ...input, ...(input.promoCode !== undefined ? { promoCode: merged.promoCode } : {}), ...(input.planIds !== undefined || input.allPlans !== undefined ? { planIds: merged.planIds } : {}) });
      await audit.append(auditFrom(actor, { action: 'offer.update', entityType: 'offer', entityId: id, before, after, ...(change.reason ? { reason: change.reason } : {}) }));
      return this.view(after);
    });
  }

  /**
   * Offers are never deleted: payments that used one keep pointing at it. Stopping (INACTIVE) ends new use. No reason is
   * asked (the Admin's decision, 2026-12-18); the audit row records who stopped or restarted it.
   */
  setStatus(actor: ActorContext, id: string, status: 'ACTIVE' | 'INACTIVE', reason?: string): Promise<OfferView> {
    return this.uow.run(async ({ offers, audit }) => {
      const before = await offers.findById(id);
      if (!before) throw new NotFoundError('Offer', id);
      if (before.status === status) throw new ConflictError(`${before.name} is already ${status === 'ACTIVE' ? 'running' : 'stopped'}.`);
      const after = await offers.update(id, { status });
      await audit.append(auditFrom(actor, { action: status === 'ACTIVE' ? 'offer.activate' : 'offer.archive', entityType: 'offer', entityId: id, before, after, ...(reason ? { reason } : {}) }));
      return this.view(after);
    });
  }

  /** A code is stored in capitals; "all plans" keeps no plan list. */
  private normalise(input: OfferInput): OfferInput {
    return { ...input, promoCode: input.promoCode ? input.promoCode.trim().toUpperCase() : null, planIds: input.allPlans ? [] : [...new Set(input.planIds)] };
  }

  private async checkRules(offers: OfferRepository, o: OfferInput): Promise<void> {
    if (o.endsOn && o.endsOn < o.startsOn) throw new BusinessRuleError('OFFER_DATES', 'The offer cannot end before it starts.');
    if (o.discountType === 'PERCENT' && o.discountValue > 100) throw new BusinessRuleError('OFFER_PERCENT', 'A percentage cannot be more than 100.');
    if (!o.allPlans) {
      if (o.planIds.length === 0) throw new BusinessRuleError('OFFER_NEEDS_PLANS', 'Pick the plans this offer applies to, or choose all plans.');
      if ((await offers.countPlans(o.planIds)) !== o.planIds.length) throw new BusinessRuleError('OFFER_UNKNOWN_PLAN', 'One of the chosen plans does not exist.');
    }
  }

  private async assertUnique(offers: OfferRepository, name: string, promoCode: string | null, selfId: string | undefined): Promise<void> {
    const sameName = await offers.findByName(name);
    if (sameName && sameName.id !== selfId) throw new ConflictError(`An offer named “${name}” already exists.`);
    if (promoCode) {
      const sameCode = await offers.findByPromoCode(promoCode);
      if (sameCode && sameCode.id !== selfId) throw new ConflictError(`The promo code ${promoCode} is already used by another offer.`);
    }
  }
}
