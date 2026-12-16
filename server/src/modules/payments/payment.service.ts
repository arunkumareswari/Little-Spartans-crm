import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, ConflictError, NotFoundError } from '../../core/errors.js';
import type { ConfirmedChange } from '../../core/pagination.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { todayIst } from '../../lib/time-ist.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { NewPayment, Payment, PaymentFilter, PaymentRepository } from './payment.repository.js';

type PaymentRepos = { payments: PaymentRepository; audit: AuditRepository };

export type PaymentInput = Pick<NewPayment, 'childId' | 'periodFrom' | 'periodTo' | 'amountInr' | 'method' | 'reference' | 'paidOn' | 'notes'> & {
  programId?: string | null | undefined;
  planId?: string | null | undefined;
  offerId?: string | null | undefined;
  discountInr?: number | undefined;
};

/** Indian financial year (April to March) of an IST date, as "2627" for 1 Apr 2026 to 31 Mar 2027. Receipt numbers restart each year. */
export function financialYear(ymd: string): string {
  const year = Number(ymd.slice(0, 4));
  const start = Number(ymd.slice(5, 7)) >= 4 ? year : year - 1;
  return `${String(start % 100).padStart(2, '0')}${String((start + 1) % 100).padStart(2, '0')}`;
}

/** Money received from parents: recorded by the front desk, never edited or deleted, only voided with a reason. */
export class PaymentService {
  constructor(
    private readonly uow: UnitOfWork<PaymentRepos>,
    private readonly clock: Clock,
  ) {}

  list(filter: PaymentFilter, page: number, limit: number) {
    return this.uow.repos.payments.list(filter, page, limit);
  }

  /** Month defaults to the current IST month. */
  summary(month?: string) {
    const today = todayIst(this.clock.now());
    return this.uow.repos.payments.summary(month ?? today.slice(0, 7), today);
  }

  record(actor: ActorContext, input: PaymentInput): Promise<Payment> {
    return this.uow.run(async ({ payments, audit }) => {
      if (input.periodTo < input.periodFrom) throw new BusinessRuleError('PAYMENT_PERIOD', 'The last month cannot be before the first month.');
      if (!(await payments.childExists(input.childId))) throw new NotFoundError('Kid', input.childId);
      const name = async (id: string | null | undefined, find: (id: string) => Promise<string | null>, what: string) => {
        if (!id) return null;
        const found = await find(id);
        if (!found) throw new NotFoundError(what, id);
        return found;
      };
      const programName = await name(input.programId, (i) => payments.programName(i), 'Program');
      const planName = await name(input.planId, (i) => payments.planName(i), 'Plan');
      const offerName = await name(input.offerId, (i) => payments.offerName(i), 'Offer');
      const fy = financialYear(todayIst(this.clock.now()));
      const receiptNo = `LS-RCPT-${fy}-${String(await payments.nextReceiptNumber(fy)).padStart(4, '0')}`;
      const created = await payments.create(
        {
          childId: input.childId, programId: input.programId ?? null, programName, planId: input.planId ?? null, planName, offerId: input.offerId ?? null, offerName,
          periodFrom: input.periodFrom, periodTo: input.periodTo, amountInr: input.amountInr, discountInr: input.discountInr ?? 0, method: input.method,
          reference: input.reference, paidOn: input.paidOn, notes: input.notes,
        },
        receiptNo,
        actor.userId,
      );
      await audit.append(auditFrom(actor, { action: 'payment.create', entityType: 'payment', entityId: created.id, after: created }));
      return created;
    });
  }

  /** A wrong entry is kept on record as VOID, so receipts and totals stay traceable. */
  voidPayment(actor: ActorContext, id: string, change: ConfirmedChange): Promise<Payment> {
    return this.uow.run(async ({ payments, audit }) => {
      const before = await payments.findById(id);
      if (!before) throw new NotFoundError('Payment', id);
      if (before.status === 'VOID') throw new ConflictError(`${before.receiptNo} is already void.`);
      const after = await payments.markVoid(id, change.reason);
      await audit.append(auditFrom(actor, { action: 'payment.void', entityType: 'payment', entityId: id, before, after, reason: change.reason }));
      return after;
    });
  }
}
