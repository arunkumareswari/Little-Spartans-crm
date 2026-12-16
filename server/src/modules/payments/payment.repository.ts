import type { PaymentMethod, PaymentStatus, Prisma } from '@prisma/client';
import type { DbClient } from '../../lib/prisma.js';

/** A payment as the app returns it. Months are "YYYY-MM", dates "YYYY-MM-DD". */
export interface Payment {
  id: string;
  receiptNo: string;
  childId: string;
  childCode: string;
  childName: string;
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
  method: PaymentMethod;
  reference: string | null;
  paidOn: string;
  notes: string | null;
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
  method: PaymentMethod;
  reference: string | null;
  paidOn: string;
  notes: string | null;
}

export interface PaymentFilter {
  childId?: string | undefined;
  /** "YYYY-MM": payments received in that month. */
  month?: string | undefined;
  method?: PaymentMethod | undefined;
  q?: string | undefined;
}

export interface PaymentRepository {
  list(filter: PaymentFilter, page: number, limit: number): Promise<{ items: Payment[]; total: number; collectedInr: number }>;
  findById(id: string): Promise<Payment | null>;
  create(input: NewPayment, receiptNo: string, createdBy: string): Promise<Payment>;
  markVoid(id: string, reason: string): Promise<Payment>;
  nextReceiptNumber(financialYear: string): Promise<number>;
  childExists(id: string): Promise<boolean>;
  programName(id: string): Promise<string | null>;
  planName(id: string): Promise<string | null>;
  offerName(id: string): Promise<string | null>;
}

const include = { child: { select: { code: true, firstName: true, lastName: true } } } as const;
const monthDate = (m: string): Date => new Date(`${m}-01T00:00:00.000Z`);
const dayDate = (d: string): Date => new Date(`${d}T00:00:00.000Z`);
const ym = (d: Date): string => d.toISOString().slice(0, 7);
const ymd = (d: Date): string => d.toISOString().slice(0, 10);

type Row = Prisma.PaymentGetPayload<{ include: typeof include }>;

function toPayment(r: Row): Payment {
  return {
    id: r.id, receiptNo: r.receiptNo, childId: r.childId, childCode: r.child.code,
    childName: [r.child.firstName, r.child.lastName].filter(Boolean).join(' '),
    programId: r.programId, programName: r.programName, planId: r.planId, planName: r.planName, offerId: r.offerId, offerName: r.offerName,
    periodFrom: ym(r.periodFrom), periodTo: ym(r.periodTo), amountInr: r.amountInr, discountInr: r.discountInr, method: r.method,
    reference: r.reference, paidOn: ymd(r.paidOn), notes: r.notes, status: r.status, voidReason: r.voidReason, createdAt: r.createdAt,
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
        ? { OR: [{ receiptNo: { contains: filter.q, mode: 'insensitive' } }, { child: { code: { contains: filter.q, mode: 'insensitive' } } }, { child: { firstName: { contains: filter.q, mode: 'insensitive' } } }, { child: { lastName: { contains: filter.q, mode: 'insensitive' } } }] }
        : {}),
    };
    const [rows, total, sum] = await Promise.all([
      this.db.payment.findMany({ where, include, orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * limit, take: limit }),
      this.db.payment.count({ where }),
      this.db.payment.aggregate({ where: { ...where, status: 'PAID' }, _sum: { amountInr: true } }),
    ]);
    return { items: rows.map(toPayment), total, collectedInr: sum._sum.amountInr ?? 0 };
  }

  async findById(id: string): Promise<Payment | null> {
    const row = await this.db.payment.findUnique({ where: { id }, include });
    return row ? toPayment(row) : null;
  }

  async create(input: NewPayment, receiptNo: string, createdBy: string): Promise<Payment> {
    const { periodFrom, periodTo, paidOn, ...rest } = input;
    const row = await this.db.payment.create({
      data: { ...rest, receiptNo, createdBy, periodFrom: monthDate(periodFrom), periodTo: monthDate(periodTo), paidOn: dayDate(paidOn) },
      include,
    });
    return toPayment(row);
  }

  async markVoid(id: string, reason: string): Promise<Payment> {
    return toPayment(await this.db.payment.update({ where: { id }, data: { status: 'VOID', voidReason: reason, voidedAt: new Date() }, include }));
  }

  async nextReceiptNumber(financialYear: string): Promise<number> {
    const rows = await this.db.$queryRaw<{ value: number }[]>`
      INSERT INTO id_sequences (name, value) VALUES (${`receipt:${financialYear}`}, 1)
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
