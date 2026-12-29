import { compensationStates } from '../kids/compensation-state.js';
import { dueDates, NO_COMPENSATION } from '../kids/due-date.js';
import type { BillingCompany, PaymentMethod, PaymentStatus, Prisma } from '@prisma/client';
import type { DbClient } from '../../lib/prisma.js';

/** A payment as the app returns it. Months are "YYYY-MM", dates "YYYY-MM-DD". */
export interface Payment {
  id: string;
  receiptNo: string;
  childId: string;
  childCode: string;
  childName: string;
  /** The kid's primary parent, for the invoice. */
  parentName: string | null;
  parentPhone: string | null;
  company: BillingCompany | null;
  /** Location of the kid's batch when it was recorded. */
  centerName: string | null;
  invoiceNo: string | null;
  programId: string | null;
  programName: string | null;
  planId: string | null;
  planName: string | null;
  offerId: string | null;
  offerName: string | null;
  periodFrom: string;
  periodTo: string;
  amountInr: number;
  discountInr: number;
  /** Part of amount + discount; 0 when none was collected. */
  registrationFeeInr: number;
  method: PaymentMethod;
  reference: string | null;
  paidOn: string;
  notes: string | null;
  /** A proof file is stored; read it from GET /payments/:id/proof. */
  hasProof: boolean;
  status: PaymentStatus;
  voidReason: string | null;
  createdAt: Date;
}

export interface NewPayment {
  childId: string;
  programId: string | null;
  programName: string | null;
  planId: string | null;
  planName: string | null;
  offerId: string | null;
  offerName: string | null;
  periodFrom: string;
  periodTo: string;
  amountInr: number;
  discountInr: number;
  /** Part of amount + discount; 0 when none was collected. */
  registrationFeeInr: number;
  method: PaymentMethod;
  reference: string | null;
  paidOn: string;
  notes: string | null;
  proofKey: string | null;
  centerName: string | null;
}

export interface PaymentNumbers {
  receiptNo: string;
  company: BillingCompany;
  invoiceNo: string;
}

export interface PaymentFilter {
  childId?: string | undefined;
  /** "YYYY-MM": payments received in that month. */
  month?: string | undefined;
  method?: PaymentMethod | undefined;
  q?: string | undefined;
}

/** A kid in a follow-up list, with the estimated monthly fee (see `monthlyRateInr`). */
export interface FollowUpKid {
  childId: string;
  code: string;
  name: string;
  programId: string;
  programName: string;
  estMonthlyInr: number;
  /** Last day the paid months cover, or null when the kid never paid. */
  paidUntil: string | null;
  /** The day the next fee is due: the day after the paid months end, or the start date when nothing was paid yet. */
  dueFrom: string;
  /** Days past paidUntil (or the start date) for overdue kids; 0 otherwise. */
  daysOverdue: number;
}

/** The numbers of the KPI cards. Collected, outstanding and rate are for `month`; renewals and overdue are as of today. */
/** A kid whose plan ends soon, or ended and was not renewed. */
export interface PlanRenewal {
  enrolmentId: string;
  childId: string;
  code: string;
  name: string;
  programName: string;
  planName: string | null;
  planPriceInr: number | null;
  endDate: string;
  ended: boolean;
}

export interface PaymentSummary {
  month: string;
  collectedInr: number;
  count: number;
  previousInr: number;
  todayInr: number;
  todayCount: number;
  cashInr: number;
  onlineInr: number;
  byMethod: { method: PaymentMethod; amountInr: number; count: number }[];
  enrolledKids: number;
  /** Estimated fees of all kids enrolled in the month, and the part not covered by any payment. */
  expectedInr: number;
  outstandingInr: number;
  /** Kids enrolled in the month with no payment that covers it. */
  notPaid: FollowUpKid[];
  /** Enrolled kids whose paid months end within the next 30 days. */
  renewals: FollowUpKid[];
  /** Plans that end within 30 days, or ended in the last 60 days, with no next term yet. Oldest end first. */
  planRenewals: PlanRenewal[];
  /** Enrolled kids unpaid for more than 7 days. */
  overdue: FollowUpKid[];
}

export interface PaymentRepository {
  summary(month: string, today: string): Promise<PaymentSummary>;
  list(filter: PaymentFilter, page: number, limit: number): Promise<{ items: Payment[]; total: number; collectedInr: number }>;
  findById(id: string): Promise<Payment | null>;
  create(input: NewPayment, numbers: PaymentNumbers, createdBy: string): Promise<Payment>;
  markVoid(id: string, reason: string): Promise<Payment>;
  proofKey(id: string): Promise<string | null>;
  /** Changes the fields given; the receipt number never changes. */
  update(id: string, data: Partial<NewPayment>): Promise<Payment>;
  nextReceiptNumber(financialYear: string): Promise<number>;
  nextInvoiceNumber(company: BillingCompany, month: string): Promise<number>;
  /** Location of the batch this payment is for: the kid's batch of that program, else the kid's latest one. */
  centerNameFor(childId: string, programId: string | null, periodTo: string): Promise<string | null>;
  childExists(id: string): Promise<boolean>;
  programName(id: string): Promise<string | null>;
  planName(id: string): Promise<string | null>;
  offerName(id: string): Promise<string | null>;
}

const include = {
  child: { select: { code: true, firstName: true, lastName: true, guardianships: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }], take: 1, select: { parent: { select: { fullName: true, phoneE164: true } } } } } },
} satisfies Prisma.PaymentInclude;
const monthDate = (m: string): Date => new Date(`${m}-01T00:00:00.000Z`);
const dayDate = (d: string): Date => new Date(`${d}T00:00:00.000Z`);
const ym = (d: Date): string => d.toISOString().slice(0, 7);
const ymd = (d: Date): string => d.toISOString().slice(0, 10);
const addMonthsUtc = (d: Date, n: number): Date => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
const addDaysUtc = (d: Date, n: number): Date => new Date(d.getTime() + n * 86_400_000);
const lastDayOfMonth = (firstOfMonth: Date): Date => addDaysUtc(addMonthsUtc(firstOfMonth, 1), -1);

/**
 * Estimated monthly fee of a kid until the enrolment stores its plan price: the latest payment spread over the months it
 * covers, before any discount and without the registration fee (Quarterly Rs 7,500 for 3 months = Rs 2,500 a month).
 */
export function monthlyRateInr(p: { periodFrom: Date; periodTo: Date; amountInr: number; discountInr: number; registrationFeeInr: number }): number {
  const months = (p.periodTo.getUTCFullYear() - p.periodFrom.getUTCFullYear()) * 12 + p.periodTo.getUTCMonth() - p.periodFrom.getUTCMonth() + 1;
  return Math.round((p.amountInr + p.discountInr - p.registrationFeeInr) / Math.max(1, months));
}

type Row = Prisma.PaymentGetPayload<{ include: typeof include }>;

function toPayment(r: Row): Payment {
  const parent = r.child.guardianships[0]?.parent;
  return {
    id: r.id, receiptNo: r.receiptNo, childId: r.childId, childCode: r.child.code,
    childName: [r.child.firstName, r.child.lastName].filter(Boolean).join(' '),
    parentName: parent?.fullName ?? null, parentPhone: parent?.phoneE164 ?? null, company: r.company, centerName: r.centerName, invoiceNo: r.invoiceNo, registrationFeeInr: r.registrationFeeInr,
    programId: r.programId, programName: r.programName, planId: r.planId, planName: r.planName, offerId: r.offerId, offerName: r.offerName,
    periodFrom: ym(r.periodFrom), periodTo: ym(r.periodTo), amountInr: r.amountInr, discountInr: r.discountInr, method: r.method,
    reference: r.reference, paidOn: ymd(r.paidOn), notes: r.notes, hasProof: r.proofKey !== null, status: r.status, voidReason: r.voidReason, createdAt: r.createdAt,
  };
}

export class PrismaPaymentRepository implements PaymentRepository {
  constructor(private readonly db: DbClient) {}

  async list(filter: PaymentFilter, page: number, limit: number) {
    const where: Prisma.PaymentWhereInput = {
      ...(filter.childId ? { childId: filter.childId } : {}),
      ...(filter.method ? { method: filter.method } : {}),
      ...(filter.month ? { paidOn: { gte: monthDate(filter.month), lt: new Date(Date.UTC(Number(filter.month.slice(0, 4)), Number(filter.month.slice(5, 7)), 1)) } } : {}),
      ...(filter.q
        ? { OR: [{ receiptNo: { contains: filter.q, mode: 'insensitive' } }, { invoiceNo: { contains: filter.q } }, { child: { code: { contains: filter.q, mode: 'insensitive' } } }, { child: { firstName: { contains: filter.q, mode: 'insensitive' } } }, { child: { lastName: { contains: filter.q, mode: 'insensitive' } } }] }
        : {}),
    };
    const [rows, total, sum] = await Promise.all([
      this.db.payment.findMany({ where, include, orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * limit, take: limit }),
      this.db.payment.count({ where }),
      this.db.payment.aggregate({ where: { ...where, status: 'PAID' }, _sum: { amountInr: true } }),
    ]);
    return { items: rows.map(toPayment), total, collectedInr: sum._sum.amountInr ?? 0 };
  }

  async summary(month: string, today: string): Promise<PaymentSummary> {
    const from = monthDate(month);
    const next = addMonthsUtc(from, 1);
    const prev = addMonthsUtc(from, -1);
    const todayDate = dayDate(today);
    const paid = { status: 'PAID' as const };
    const enrolmentSelect = { childId: true, programId: true, startDate: true, program: { select: { name: true } }, child: { select: { code: true, firstName: true, lastName: true } } } as const;
    const [byMethod, todays, previous, inMonth, runningToday, coverage, latest, monthlyPlan] = await Promise.all([
      this.db.payment.groupBy({ by: ['method'], where: { ...paid, paidOn: { gte: from, lt: next } }, _sum: { amountInr: true }, _count: true }),
      this.db.payment.aggregate({ where: { ...paid, paidOn: todayDate }, _sum: { amountInr: true }, _count: true }),
      this.db.payment.aggregate({ where: { ...paid, paidOn: { gte: prev, lt: from } }, _sum: { amountInr: true } }),
      this.db.enrolment.findMany({ where: { status: 'ACTIVE', startDate: { lt: next }, endDate: { gte: from }, child: { status: 'ACTIVE' } }, select: enrolmentSelect, orderBy: [{ child: { firstName: 'asc' } }, { childId: 'asc' }] }),
      this.db.enrolment.findMany({ where: { status: 'ACTIVE', startDate: { lte: todayDate }, endDate: { gte: todayDate }, child: { status: 'ACTIVE' } }, select: enrolmentSelect, orderBy: [{ child: { firstName: 'asc' } }, { childId: 'asc' }] }),
      // Which months each kid has paid for: the payments that cover the chosen month, and the last month paid for.
      this.db.payment.findMany({ where: { ...paid, periodTo: { gte: from } , periodFrom: { lte: from } }, select: { childId: true } }),
      this.db.payment.findMany({ where: paid, orderBy: [{ childId: 'asc' }, { periodTo: 'desc' }, { paidOn: 'desc' }], distinct: ['childId'], select: { childId: true, periodFrom: true, periodTo: true, amountInr: true, discountInr: true, registrationFeeInr: true } }),
      this.db.membershipPlan.findFirst({ where: { status: 'ACTIVE', durationMonths: 1 }, orderBy: { sortOrder: 'asc' }, select: { priceInr: true } }),
    ]);

    const coveredInMonth = new Set(coverage.map((c) => c.childId));
    const last = new Map(latest.map((p) => [p.childId, p]));
    const fallbackInr = monthlyPlan?.priceInr ?? 0;
    const kid = (e: (typeof inMonth)[number], daysOverdue = 0): FollowUpKid => {
      const p = last.get(e.childId);
      return {
        childId: e.childId, code: e.child.code, name: [e.child.firstName, e.child.lastName].filter(Boolean).join(' '),
        programId: e.programId, programName: e.program.name,
        estMonthlyInr: p ? monthlyRateInr(p) : fallbackInr,
        paidUntil: p ? ymd(lastDayOfMonth(p.periodTo)) : null,
        dueFrom: ymd(p ? addDaysUtc(lastDayOfMonth(p.periodTo), 1) : e.startDate),
        daysOverdue,
      };
    };
    // A kid in two programs is one kid to follow up.
    const unique = <T extends { childId: string }>(rows: T[]) => [...new Map(rows.map((r) => [r.childId, r])).values()];

    const monthKids = unique(inMonth).map((e) => kid(e));
    const notPaid = monthKids.filter((k) => !coveredInMonth.has(k.childId));
    const expectedInr = monthKids.reduce((s, k) => s + k.estMonthlyInr, 0);
    const outstandingInr = notPaid.reduce((s, k) => s + k.estMonthlyInr, 0);

    const in30 = addDaysUtc(todayDate, 30);
    const ending = await this.db.enrolment.findMany({
      where: { status: 'ACTIVE', child: { status: 'ACTIVE' }, renewedBy: null, endDate: { gte: addDaysUtc(todayDate, -120), lte: in30 } },
      select: {
        id: true, childId: true, programId: true, startDate: true, endDate: true, program: { select: { name: true } }, plan: { select: { name: true, priceInr: true, extraWeeks: true } },
        child: { select: { code: true, firstName: true, lastName: true, enrolments: { where: { status: { in: ['ACTIVE', 'PENDING'] } }, select: { programId: true, startDate: true } } } },
      },
      orderBy: [{ endDate: 'asc' }, { id: 'asc' }],
    });
    const states = await compensationStates(this.db, ending.map((e) => e.id));
    // A plan is due on its due date, which can be later than its last regular class.
    const due = new Map(ending.map((e) => [e.id, dueDates(ymd(e.endDate), e.plan?.extraWeeks ?? 0, states.get(e.id) ?? NO_COMPENSATION).dueDate]));
    const planRenewals = ending
      .filter((e) => due.get(e.id)! >= ymd(addDaysUtc(todayDate, -60)) && due.get(e.id)! <= ymd(in30))
      // Already on a later term, though it was not entered as a renewal.
      .filter((e) => !e.child.enrolments.some((o) => o.startDate > e.endDate || (o.programId === e.programId && o.startDate > e.startDate)))
      .map((e): PlanRenewal => ({
        enrolmentId: e.id, childId: e.childId, code: e.child.code, name: [e.child.firstName, e.child.lastName].filter(Boolean).join(' '),
        programName: e.program.name, planName: e.plan?.name ?? null, planPriceInr: e.plan?.priceInr ?? null, endDate: due.get(e.id)!, ended: due.get(e.id)! < ymd(todayDate),
      }));
    const renewals: FollowUpKid[] = [];
    const overdue: FollowUpKid[] = [];
    for (const e of unique(runningToday)) {
      const p = last.get(e.childId);
      const paidUntil = p ? lastDayOfMonth(p.periodTo) : null;
      if (paidUntil && paidUntil >= todayDate) {
        if (paidUntil <= in30) renewals.push(kid(e));
        continue;
      }
      // Never paid: due from the start date. Paid before: due from the day after the paid months end.
      const dueFrom = paidUntil ? addDaysUtc(paidUntil, 1) : e.startDate;
      const days = Math.floor((todayDate.getTime() - dueFrom.getTime()) / 86_400_000);
      if (days > 7) overdue.push(kid(e, days));
    }
    renewals.sort((a, b) => (a.paidUntil ?? '').localeCompare(b.paidUntil ?? ''));
    overdue.sort((a, b) => b.daysOverdue - a.daysOverdue);

    const collectedInr = byMethod.reduce((s, m) => s + (m._sum.amountInr ?? 0), 0);
    const cashInr = byMethod.find((m) => m.method === 'CASH')?._sum.amountInr ?? 0;
    return {
      month,
      collectedInr,
      count: byMethod.reduce((s, m) => s + m._count, 0),
      previousInr: previous._sum.amountInr ?? 0,
      todayInr: todays._sum.amountInr ?? 0,
      todayCount: todays._count,
      cashInr,
      onlineInr: collectedInr - cashInr,
      byMethod: byMethod.map((m) => ({ method: m.method, amountInr: m._sum.amountInr ?? 0, count: m._count })).sort((a, b) => b.amountInr - a.amountInr),
      enrolledKids: monthKids.length,
      expectedInr,
      outstandingInr,
      notPaid,
      renewals,
      planRenewals,
      overdue,
    };
  }

  async findById(id: string): Promise<Payment | null> {
    const row = await this.db.payment.findUnique({ where: { id }, include });
    return row ? toPayment(row) : null;
  }

  async create(input: NewPayment, numbers: PaymentNumbers, createdBy: string): Promise<Payment> {
    const { periodFrom, periodTo, paidOn, ...rest } = input;
    const row = await this.db.payment.create({
      data: { ...rest, ...numbers, createdBy, periodFrom: monthDate(periodFrom), periodTo: monthDate(periodTo), paidOn: dayDate(paidOn) },
      include,
    });
    return toPayment(row);
  }

  async markVoid(id: string, reason: string): Promise<Payment> {
    return toPayment(await this.db.payment.update({ where: { id }, data: { status: 'VOID', voidReason: reason, voidedAt: new Date() }, include }));
  }

  async proofKey(id: string): Promise<string | null> {
    return (await this.db.payment.findUnique({ where: { id }, select: { proofKey: true } }))?.proofKey ?? null;
  }

  async update(id: string, data: Partial<NewPayment>): Promise<Payment> {
    const { periodFrom, periodTo, paidOn, ...rest } = data;
    const row = await this.db.payment.update({
      where: { id },
      data: {
        ...rest,
        ...(periodFrom ? { periodFrom: monthDate(periodFrom) } : {}),
        ...(periodTo ? { periodTo: monthDate(periodTo) } : {}),
        ...(paidOn ? { paidOn: dayDate(paidOn) } : {}),
      },
      include,
    });
    return toPayment(row);
  }

  nextReceiptNumber(financialYear: string): Promise<number> {
    return this.next(`receipt:${financialYear}`);
  }

  nextInvoiceNumber(company: BillingCompany, month: string): Promise<number> {
    return this.next(`invoice:${company}:${month}`);
  }

  async centerNameFor(childId: string, programId: string | null, periodTo: string): Promise<string | null> {
    const rows = await this.db.enrolment.findMany({
      where: { childId }, orderBy: [{ startDate: 'desc' }, { id: 'desc' }],
      select: { status: true, programId: true, startDate: true, batch: { select: { center: { select: { name: true } } } } },
    });
    // The same order as the migration: not withdrawn, the same program, already begun in the paid months, the latest.
    const end = addMonthsUtc(monthDate(periodTo), 1);
    const rank = (e: (typeof rows)[number]) => (e.status !== 'WITHDRAWN' ? 4 : 0) + (e.programId === programId ? 2 : 0) + (e.startDate < end ? 1 : 0);
    return [...rows].sort((a, b) => rank(b) - rank(a))[0]?.batch.center.name ?? null;
  }

  private async next(name: string): Promise<number> {
    const rows = await this.db.$queryRaw<{ value: number }[]>`
      INSERT INTO id_sequences (name, value) VALUES (${name}, 1)
      ON CONFLICT (name) DO UPDATE SET value = id_sequences.value + 1
      RETURNING value`;
    return rows[0]!.value;
  }

  async childExists(id: string): Promise<boolean> {
    return (await this.db.child.count({ where: { id } })) > 0;
  }
  async programName(id: string): Promise<string | null> {
    return (await this.db.program.findUnique({ where: { id }, select: { name: true } }))?.name ?? null;
  }
  async planName(id: string): Promise<string | null> {
    return (await this.db.membershipPlan.findUnique({ where: { id }, select: { name: true } }))?.name ?? null;
  }
  async offerName(id: string): Promise<string | null> {
    return (await this.db.offer.findUnique({ where: { id }, select: { name: true } }))?.name ?? null;
  }
}
