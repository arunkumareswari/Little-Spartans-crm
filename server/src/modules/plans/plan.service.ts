import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, CodedConflictError, ConflictError, NotFoundError } from '../../core/errors.js';
import { isForeignKeyViolation } from '../../lib/prisma.js';
import type { ConfirmedChange } from '../../core/pagination.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { Plan, PlanInput, PlanRepository } from './plan.repository.js';

type PlanRepos = { plans: PlanRepository; audit: AuditRepository };

/** Fields whose change alters what people pay: the Admin gives a reason for these. */
const MONEY_FIELDS: (keyof PlanInput)[] = ['priceInr', 'durationMonths', 'paidWeeks', 'extraWeeks', 'registrationFeeInr', 'reportCardFeeInr', 'breakFeeInr', 'jerseyFeeInr', 'eventsDiscountPct'];

export type PlanView = Plan;

/** Membership plans (the rate card). Permission checks are on the routes; this holds the rules and the audit trail. */
export class PlanService {
  constructor(
    private readonly uow: UnitOfWork<PlanRepos>,
    private readonly clock: Clock,
  ) {}

  list(status?: 'ACTIVE' | 'INACTIVE'): Promise<PlanView[]> {
    return this.uow.repos.plans.list(status);
  }

  async get(id: string): Promise<PlanView> {
    const plan = await this.uow.repos.plans.findById(id);
    if (!plan) throw new NotFoundError('Plan', id);
    return plan;
  }

  create(actor: ActorContext, input: PlanInput): Promise<PlanView> {
    return this.uow.run(async ({ plans, audit }) => {
      this.checkRules(input);
      if (await plans.findByName(input.name)) throw new ConflictError(`A plan named “${input.name}” already exists.`);
      const created = await plans.create(input, actor.userId);
      await audit.append(auditFrom(actor, { action: 'plan.create', entityType: 'membership_plan', entityId: created.id, after: created }));
      return created;
    });
  }

  update(actor: ActorContext, id: string, input: Partial<PlanInput>, change: Partial<ConfirmedChange>): Promise<PlanView> {
    return this.uow.run(async ({ plans, audit }) => {
      const before = await plans.findById(id);
      if (!before) throw new NotFoundError('Plan', id);
      const merged = { ...before, ...input } as Plan;
      this.checkRules(merged);
      if (input.name && input.name.toLowerCase() !== before.name.toLowerCase() && (await plans.findByName(input.name))) {
        throw new ConflictError(`A plan named “${input.name}” already exists.`);
      }
      const moneyChanged = MONEY_FIELDS.some((f) => input[f] !== undefined && input[f] !== before[f]);
      if (moneyChanged && (!change.confirm || !change.reason)) {
        throw new BusinessRuleError('REASON_REQUIRED', 'Changing a price, fee or duration needs a reason, so it is on record.');
      }
      const after = await plans.update(id, input);
      await audit.append(auditFrom(actor, { action: 'plan.update', entityType: 'membership_plan', entityId: id, before, after, ...(change.reason ? { reason: change.reason } : {}) }));
      return after;
    });
  }

  /** Deletes a plan that was never used. A plan with payments, offers or enrolled kids stays (deactivate it instead). */
  async remove(actor: ActorContext, id: string, change: ConfirmedChange): Promise<void> {
    try {
      await this.uow.run(async ({ plans, audit }) => {
        const before = await plans.findById(id);
        if (!before) throw new NotFoundError('Plan', id);
        if (await plans.isListedByProgram(id)) throw new CodedConflictError('PLAN_IN_USE', 'A program offers this plan. Untick it on the program first, or deactivate the plan instead.');
        await plans.delete(id);
        await audit.append(auditFrom(actor, { action: 'plan.delete', entityType: 'membership_plan', entityId: id, before, after: null, reason: change.reason }));
      });
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new CodedConflictError('PLAN_IN_USE', 'This plan has payments, offers or enrolled kids, so it cannot be deleted. Deactivate it instead.');
      }
      throw error;
    }
  }

  /** Deactivate hides a plan from new sales; a plan that was sold stays readable. */
  setStatus(actor: ActorContext, id: string, status: 'ACTIVE' | 'INACTIVE', change: ConfirmedChange): Promise<PlanView> {
    return this.uow.run(async ({ plans, audit }) => {
      const before = await plans.findById(id);
      if (!before) throw new NotFoundError('Plan', id);
      if (before.status === status) throw new ConflictError(`${before.name} is already ${status === 'ACTIVE' ? 'active' : 'archived'}.`);
      const after = await plans.update(id, { status });
      await audit.append(auditFrom(actor, { action: status === 'ACTIVE' ? 'plan.activate' : 'plan.archive', entityType: 'membership_plan', entityId: id, before, after, reason: change.reason }));
      return after;
    });
  }

  private checkRules(p: Pick<Plan, 'paymentWindowMonths' | 'windowEnforced'>): void {
    if (p.windowEnforced && p.paymentWindowMonths.length === 0) {
      throw new BusinessRuleError('WINDOW_NEEDS_MONTHS', 'Pick the months when this plan can be sold, or turn the rule off.');
    }
  }
}
