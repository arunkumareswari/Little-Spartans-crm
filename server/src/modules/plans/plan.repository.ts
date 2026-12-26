import type { MembershipPlan, RecordStatus } from '@prisma/client';
import type { DbClient } from '../../lib/prisma.js';

/** A membership plan as the app stores it. Dates are "YYYY-MM-DD". */
export interface Plan {
  id: string;
  name: string;
  priceInr: number;
  durationMonths: number;
  paidWeeks: number;
  extraWeeks: number;
  compensationAllowed: boolean;
  registrationFeeInr: number;
  reportCardFeeInr: number;
  breakFeeInr: number | null;
  jerseyIncluded: boolean;
  jerseyFeeInr: number | null;
  batchCertificate: boolean;
  eventsDiscountPct: number;
  freeClassFreeze: boolean;
  paymentWindowMonths: number[];
  windowEnforced: boolean;
  notes: string | null;
  sortOrder: number;
  status: RecordStatus;
  createdAt: Date;
  updatedAt: Date;
}

export type PlanInput = Omit<Plan, 'id' | 'status' | 'createdAt' | 'updatedAt'>;

export interface PlanRepository {
  list(status?: RecordStatus): Promise<Plan[]>;
  findById(id: string): Promise<Plan | null>;
  findByName(name: string): Promise<Plan | null>;
  create(input: PlanInput, createdBy: string): Promise<Plan>;
  update(id: string, input: Partial<PlanInput> & { status?: RecordStatus }): Promise<Plan>;
  /** True when a program lists this plan as one of its own. */
  isListedByProgram(id: string): Promise<boolean>;
  /** Fails with a foreign-key error when a payment, an offer or an enrolment uses the plan. */
  delete(id: string): Promise<void>;
}

function toPlan(row: MembershipPlan): Plan {
  const { createdBy: _createdBy, ...rest } = row;
  return rest;
}

export class PrismaPlanRepository implements PlanRepository {
  constructor(private readonly db: DbClient) {}

  async list(status?: RecordStatus): Promise<Plan[]> {
    const rows = await this.db.membershipPlan.findMany({ where: status ? { status } : {}, orderBy: [{ sortOrder: 'asc' }, { durationMonths: 'asc' }, { name: 'asc' }] });
    return rows.map(toPlan);
  }

  async findById(id: string): Promise<Plan | null> {
    const row = await this.db.membershipPlan.findUnique({ where: { id } });
    return row ? toPlan(row) : null;
  }

  async findByName(name: string): Promise<Plan | null> {
    const row = await this.db.membershipPlan.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } });
    return row ? toPlan(row) : null;
  }

  async create(input: PlanInput, createdBy: string): Promise<Plan> {
    return toPlan(await this.db.membershipPlan.create({ data: { ...input, createdBy } }));
  }

  async isListedByProgram(id: string): Promise<boolean> {
    return (await this.db.program.count({ where: { deletedAt: null, planIds: { has: id } } })) > 0;
  }

  async delete(id: string): Promise<void> {
    await this.db.membershipPlan.delete({ where: { id } });
  }

  async update(id: string, input: Partial<PlanInput> & { status?: RecordStatus }): Promise<Plan> {
    return toPlan(await this.db.membershipPlan.update({ where: { id }, data: input }));
  }
}
