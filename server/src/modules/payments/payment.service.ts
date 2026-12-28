import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, ConflictError, NotFoundError } from '../../core/errors.js';
import type { ConfirmedChange } from '../../core/pagination.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { randomUUID } from 'node:crypto';
import type { FileStore } from '../../integrations/file-store.js';
import { parseProofDataUrl } from '../../lib/image-upload.js';
import { todayIst } from '../../lib/time-ist.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { DomainEventRepository } from '../events/domain-event.repository.js';
import { billingCompany, invoiceMonth, invoiceNumber } from './billing-company.js';
import type { NewPayment, Payment, PaymentFilter, PaymentRepository } from './payment.repository.js';

type PaymentRepos = { payments: PaymentRepository; audit: AuditRepository; events: DomainEventRepository };

export type PaymentInput = Pick<NewPayment, 'childId' | 'periodFrom' | 'periodTo' | 'amountInr' | 'method' | 'reference' | 'paidOn' | 'notes'> & {
  programId?: string | null | undefined;
  planId?: string | null | undefined;
  offerId?: string | null | undefined;
  discountInr?: number | undefined;
  registrationFeeInr?: number | undefined;
  /** Optional proof as a data URL: JPG, PNG or PDF up to 5 MB. */
  proof?: string | undefined;
};

/** Indian financial year (April to March) of an IST date, as "2627" for 1 Apr 2026 to 31 Mar 2027. Receipt numbers restart each year. */
export function financialYear(ymd: string): string {
  const year = Number(ymd.slice(0, 4));
  const start = Number(ymd.slice(5, 7)) >= 4 ? year : year - 1;
  return `${String(start % 100).padStart(2, '0')}${String((start + 1) % 100).padStart(2, '0')}`;
}

function checkRegistrationFee(p: { registrationFeeInr: number; amountInr: number; discountInr: number }): void {
  if (p.registrationFeeInr > p.amountInr + p.discountInr) throw new BusinessRuleError('PAYMENT_REGISTRATION', 'The registration fee cannot be more than the amount received.');
}

/** Money received from parents: recorded by the front desk, never edited or deleted, only voided with a reason. */
export class PaymentService {
  constructor(
    private readonly uow: UnitOfWork<PaymentRepos>,
    private readonly clock: Clock,
    private readonly files: FileStore,
  ) {}

  /** Checks and stores a proof file; returns its key. Stored before the row is written, so a failed save leaves no row pointing at nothing. */
  private async storeProof(dataUrl: string): Promise<string> {
    const proof = parseProofDataUrl(dataUrl);
    const key = `payments/${randomUUID()}.${proof.ext}`;
    await this.files.save(key, proof.data);
    return key;
  }

  list(filter: PaymentFilter, page: number, limit: number) {
    return this.uow.repos.payments.list(filter, page, limit);
  }

  /** Month defaults to the current IST month. */
  summary(month?: string) {
    const today = todayIst(this.clock.now());
    return this.uow.repos.payments.summary(month ?? today.slice(0, 7), today);
  }

  async record(actor: ActorContext, input: PaymentInput): Promise<Payment> {
    const proofKey = input.proof ? await this.storeProof(input.proof) : null;
    return this.uow.run(async ({ payments, audit, events }) => {
      if (input.periodTo < input.periodFrom) throw new BusinessRuleError('PAYMENT_PERIOD', 'The last month cannot be before the first month.');
      if (!(await payments.childExists(input.childId))) throw new NotFoundError('Kid', input.childId);
      const registrationFeeInr = input.registrationFeeInr ?? 0;
      checkRegistrationFee({ registrationFeeInr, amountInr: input.amountInr, discountInr: input.discountInr ?? 0 });
      const name = async (id: string | null | undefined, find: (id: string) => Promise<string | null>, what: string) => {
        if (!id) return null;
        const found = await find(id);
        if (!found) throw new NotFoundError(what, id);
        return found;
      };
      const programName = await name(input.programId, (i) => payments.programName(i), 'Program');
      const planName = await name(input.planId, (i) => payments.planName(i), 'Plan');
      const offerName = await name(input.offerId, (i) => payments.offerName(i), 'Offer');
      const centerName = await payments.centerNameFor(input.childId, input.programId ?? null, input.periodTo);
      if (!centerName) throw new BusinessRuleError('PAYMENT_NO_BATCH', 'Enrol the kid in a batch first. The invoice depends on the location.');
      const company = billingCompany(centerName);
      const invoiceNo = invoiceNumber(await payments.nextInvoiceNumber(company, invoiceMonth(input.paidOn)), input.paidOn);
      const fy = financialYear(todayIst(this.clock.now()));
      const receiptNo = `LS-RCPT-${fy}-${String(await payments.nextReceiptNumber(fy)).padStart(4, '0')}`;
      const created = await payments.create(
        {
          childId: input.childId, programId: input.programId ?? null, programName, planId: input.planId ?? null, planName, offerId: input.offerId ?? null, offerName,
          periodFrom: input.periodFrom, periodTo: input.periodTo, amountInr: input.amountInr, discountInr: input.discountInr ?? 0, registrationFeeInr, method: input.method,
          reference: input.reference, paidOn: input.paidOn, notes: input.notes, proofKey, centerName,
        },
        { receiptNo, company, invoiceNo },
        actor.userId,
      );
      await audit.append(auditFrom(actor, { action: 'payment.create', entityType: 'payment', entityId: created.id, after: created }));
      // For the WhatsApp receipt (and any later listener), in the same transaction as the payment.
      await events.append('PAYMENT_RECORDED', { paymentId: created.id, childId: created.childId });
      return created;
    });
  }

  /**
   * Corrects a payment or fills in what came later (parents often send the transaction ID or screenshot afterwards).
   * No reason is asked (the Admin's decision, 2026-12-18); the audit row keeps who changed it, before and after. The
   * receipt and invoice numbers stay, so a change that needs another company or another month's number is refused: that
   * payment is voided and added again. A void payment is closed.
   */
  async edit(actor: ActorContext, id: string, input: Partial<PaymentInput>): Promise<Payment> {
    const before = await this.uow.repos.payments.findById(id);
    if (!before) throw new NotFoundError('Payment', id);
    if (before.status === 'VOID') throw new ConflictError(`${before.receiptNo} is void.`);
    const next = {
      childId: input.childId ?? before.childId, programId: input.programId !== undefined ? input.programId : before.programId,
      planId: input.planId !== undefined ? input.planId : before.planId, offerId: input.offerId !== undefined ? input.offerId : before.offerId,
      periodFrom: input.periodFrom ?? before.periodFrom, periodTo: input.periodTo ?? before.periodTo, amountInr: input.amountInr ?? before.amountInr,
      discountInr: input.discountInr ?? before.discountInr, registrationFeeInr: input.registrationFeeInr ?? before.registrationFeeInr, method: input.method ?? before.method, paidOn: input.paidOn ?? before.paidOn,
      reference: input.reference !== undefined ? input.reference : before.reference, notes: input.notes !== undefined ? input.notes : before.notes,
    };
    const changed = (Object.keys(next) as (keyof typeof next)[]).filter((k) => next[k] !== before[k]);
    if (next.periodTo < next.periodFrom) throw new BusinessRuleError('PAYMENT_PERIOD', 'The last month cannot be before the first month.');
    checkRegistrationFee(next);
    if (changed.length === 0 && !input.proof) return before;
    const proofKey = input.proof ? await this.storeProof(input.proof) : undefined;
    return this.uow.run(async ({ payments, audit }) => {
      if (next.childId !== before.childId && !(await payments.childExists(next.childId))) throw new NotFoundError('Kid', next.childId);
      let centerName = before.centerName;
      if (before.invoiceNo) {
        const again = 'Void this payment and add it again.';
        if (invoiceMonth(next.paidOn) !== invoiceMonth(before.paidOn)) throw new BusinessRuleError('PAYMENT_INVOICED', `Invoice ${before.invoiceNo} belongs to another month. ${again}`);
        if (next.childId !== before.childId || next.programId !== before.programId) {
          centerName = await payments.centerNameFor(next.childId, next.programId, next.periodTo);
          if (!centerName || billingCompany(centerName) !== before.company) throw new BusinessRuleError('PAYMENT_INVOICED', `Invoice ${before.invoiceNo} is from the other company. ${again}`);
        }
      }
      const name = async (id: string | null, find: (id: string) => Promise<string | null>, what: string) => {
        if (!id) return null;
        const found = await find(id);
        if (!found) throw new NotFoundError(what, id);
        return found;
      };
      const data = {
        ...next,
        centerName,
        programName: next.programId === before.programId ? before.programName : await name(next.programId, (i) => payments.programName(i), 'Program'),
        planName: next.planId === before.planId ? before.planName : await name(next.planId, (i) => payments.planName(i), 'Plan'),
        offerName: next.offerId === before.offerId ? before.offerName : await name(next.offerId, (i) => payments.offerName(i), 'Offer'),
        ...(proofKey ? { proofKey } : {}),
      };
      const beforeKey = proofKey ? await payments.proofKey(id) : undefined;
      const after = await payments.update(id, data);
      await audit.append(auditFrom(actor, {
        action: 'payment.update', entityType: 'payment', entityId: id,
        before: { ...before, ...(proofKey ? { proofKey: beforeKey } : {}) }, after: { ...after, ...(proofKey ? { proofKey } : {}) },
      }));
      return after;
    });
  }

  /** The stored proof file. */
  async proof(id: string): Promise<{ data: Buffer; contentType: string }> {
    const key = await this.uow.repos.payments.proofKey(id);
    const data = key ? await this.files.read(key) : null;
    if (!key || !data) throw new NotFoundError('Payment proof', id);
    const contentType = key.endsWith('.pdf') ? 'application/pdf' : key.endsWith('.png') ? 'image/png' : 'image/jpeg';
    return { data, contentType };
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
