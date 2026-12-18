import type { OfferDiscountType, RecordStatus } from '@prisma/client';
import type { DbClient } from '../../lib/prisma.js';

/** An offer as the app stores it. Dates are "YYYY-MM-DD". */
export interface Offer {
  id: string;
  name: string;
  discountType: OfferDiscountType;
  discountValue: number;
  startsOn: string;
  endsOn: string | null;
  allPlans: boolean;
  promoCode: string | null;
  maxRedemptions: number | null;
  notes: string | null;
  status: RecordStatus;
  planIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface OfferInput {
  name: string;
  discountType: OfferDiscountType;
  discountValue: number;
  startsOn: string;
  endsOn: string | null;
  allPlans: boolean;
  promoCode: string | null;
  maxRedemptions: number | null;
  notes: string | null;
  planIds: string[];
}

/** How an offer did, overall and per program. */
export interface OfferStatsRow {
  programName: string;
  /** Enquiries that came in while the offer ran (enquiries do not record an offer, so the dates decide). */
  enquiries: number;
  /** Kids enrolled with this offer: they paid with it on the Payments page (void payments left out). */
  enrolled: number;
  discountInr: number;
}
export interface OfferStats extends Omit<OfferStatsRow, 'programName'> {
  offerId: string;
  byProgram: OfferStatsRow[];
}

export interface OfferRepository {
  /** `from` and `to` are the UTC instants of the offer's first day and the day after its last (IST). */
  stats(offerId: string, from: Date, to: Date): Promise<OfferStats>;
  list(status?: RecordStatus): Promise<Offer[]>;
  findById(id: string): Promise<Offer | null>;
  findByName(name: string): Promise<Offer | null>;
  findByPromoCode(code: string): Promise<Offer | null>;
  create(input: OfferInput, createdBy: string): Promise<Offer>;
  update(id: string, input: Partial<OfferInput> & { status?: RecordStatus }): Promise<Offer>;
  /** How many of these plan ids exist. */
  countPlans(ids: string[]): Promise<number>;
}

const include = { plans: { select: { planId: true } } } as const;
const toDate = (s: string | null): Date | null => (s ? new Date(`${s}T00:00:00.000Z`) : null);
const ymd = (d: Date): string => d.toISOString().slice(0, 10);

function toOffer(row: {
  id: string; name: string; discountType: OfferDiscountType; discountValue: number; startsOn: Date; endsOn: Date | null; allPlans: boolean;
  promoCode: string | null; maxRedemptions: number | null; notes: string | null; status: RecordStatus; createdAt: Date; updatedAt: Date;
  plans: { planId: string }[];
}): Offer {
  const { plans, startsOn, endsOn, ...rest } = row;
  return { ...rest, startsOn: ymd(startsOn), endsOn: endsOn ? ymd(endsOn) : null, planIds: plans.map((p) => p.planId) };
}

export class PrismaOfferRepository implements OfferRepository {
  constructor(private readonly db: DbClient) {}

  async stats(offerId: string, from: Date, to: Date): Promise<OfferStats> {
    const [leads, payments] = await Promise.all([
      this.db.lead.findMany({ where: { createdAt: { gte: from, lt: to } }, select: { program: { select: { name: true } } } }),
      this.db.payment.findMany({ where: { offerId, status: 'PAID' }, select: { childId: true, programName: true, discountInr: true } }),
    ]);
    const rows = new Map<string, OfferStatsRow & { kids: Set<string> }>();
    const row = (name: string | null | undefined) => {
      const key = name || 'No program';
      if (!rows.has(key)) rows.set(key, { programName: key, enquiries: 0, enrolled: 0, discountInr: 0, kids: new Set() });
      return rows.get(key)!;
    };
    for (const l of leads) {
      row(l.program?.name).enquiries += 1;
    }
    const allKids = new Set<string>();
    for (const p of payments) {
      const r = row(p.programName);
      r.kids.add(p.childId);
      r.discountInr += p.discountInr;
      allKids.add(p.childId);
    }
    const byProgram = [...rows.values()]
      .map(({ kids, ...r }) => ({ ...r, enrolled: kids.size }))
      .sort((a, b) => b.enquiries + b.enrolled - (a.enquiries + a.enrolled) || a.programName.localeCompare(b.programName));
    return {
      offerId,
      enquiries: leads.length,
      enrolled: allKids.size,
      discountInr: payments.reduce((sum, p) => sum + p.discountInr, 0),
      byProgram,
    };
  }

  async list(status?: RecordStatus): Promise<Offer[]> {
    const rows = await this.db.offer.findMany({ where: status ? { status } : {}, include, orderBy: [{ startsOn: 'desc' }, { name: 'asc' }] });
    return rows.map(toOffer);
  }

  async findById(id: string): Promise<Offer | null> {
    const row = await this.db.offer.findUnique({ where: { id }, include });
    return row ? toOffer(row) : null;
  }

  async findByName(name: string): Promise<Offer | null> {
    const row = await this.db.offer.findFirst({ where: { name: { equals: name, mode: 'insensitive' } }, include });
    return row ? toOffer(row) : null;
  }

  async findByPromoCode(code: string): Promise<Offer | null> {
    const row = await this.db.offer.findUnique({ where: { promoCode: code }, include });
    return row ? toOffer(row) : null;
  }

  async create(input: OfferInput, createdBy: string): Promise<Offer> {
    const { planIds, startsOn, endsOn, ...rest } = input;
    const row = await this.db.offer.create({
      data: { ...rest, startsOn: toDate(startsOn)!, endsOn: toDate(endsOn), createdBy, plans: { create: planIds.map((planId) => ({ planId })) } },
      include,
    });
    return toOffer(row);
  }

  async update(id: string, input: Partial<OfferInput> & { status?: RecordStatus }): Promise<Offer> {
    const { planIds, startsOn, endsOn, ...rest } = input;
    if (planIds) {
      await this.db.offerPlan.deleteMany({ where: { offerId: id } });
      await this.db.offerPlan.createMany({ data: planIds.map((planId) => ({ offerId: id, planId })) });
    }
    const row = await this.db.offer.update({
      where: { id },
      data: { ...rest, ...(startsOn !== undefined ? { startsOn: toDate(startsOn)! } : {}), ...(endsOn !== undefined ? { endsOn: toDate(endsOn) } : {}) },
      include,
    });
    return toOffer(row);
  }

  countPlans(ids: string[]): Promise<number> {
    return this.db.membershipPlan.count({ where: { id: { in: ids } } });
  }
}
