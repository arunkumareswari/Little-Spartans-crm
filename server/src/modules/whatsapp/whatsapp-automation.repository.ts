import { Prisma, type WhatsappAutomation, type WhatsappAutomationKey, type WhatsappMessageStatus } from '@prisma/client';
import type { DbClient } from '../../lib/prisma.js';
import { MISSING_DATA, missingText } from './whatsapp-variables.js';

export type { WhatsappAutomation, WhatsappAutomationKey };

export interface AutomationChange {
  enabled: boolean;
  enabledAt: Date | null;
  templateName: string | null;
  templateLanguage: string | null;
  params: { source: string; text?: string | undefined }[];
  offsetDays: number;
  updatedBy: string;
}

/** A parent a message may go to: the kid's primary guardian. */
export interface Guardian {
  id: string;
  fullName: string;
  phoneE164: string;
  whatsappOptIn: boolean;
  whatsappMarketingOptIn: boolean;
}

export interface PaymentContext {
  id: string;
  status: 'PAID' | 'VOID';
  receiptNo: string;
  amountInr: number;
  paidFor: string | null;
  periodFrom: Date;
  periodTo: Date;
  paidOn: Date;
  startDate: Date | null;
  childId: string;
  kidName: string;
  parents: Guardian[];
}

export interface EnrolmentContext {
  id: string;
  status: 'ACTIVE' | 'PENDING' | 'WITHDRAWN';
  childId: string;
  kidName: string;
  programName: string;
  batchName: string;
  centerName: string;
  daysOfWeek: number[];
  startTime: string;
  firstSessionDate: Date;
  parents: Guardian[];
}

export interface KidContext {
  childId: string;
  kidName: string;
  parents: Guardian[];
}

export interface DemoContext {
  id: string;
  booked: boolean;
  leadId: string;
  kidName: string;
  programName: string;
  centerName: string;
  demoDate: Date;
  startTime: string;
  /** The enquiry's own consent: they need not be a parent yet. */
  contact: Guardian;
}

/** One kid or enquiry of a phone number, with the latest facts a message to that person may mention. */
export interface PersonOfPhone {
  name: string;
  enquiry: boolean;
  parentName: string;
  programName: string | null;
  centerName: string | null;
  enrolment: { batchName: string; daysOfWeek: number[]; startTime: string; startDate: Date; firstSessionDate: Date } | null;
  /** The latest payment that is not void. */
  payment: { receiptNo: string; amountInr: number; paidFor: string | null; periodFrom: Date; periodTo: Date; paidOn: Date } | null;
  /** The last month any payment covers (its first day). */
  paidTo: Date | null;
  demo: { demoDate: Date; startTime: string } | null;
}

export interface AutomationMessage {
  automation: WhatsappAutomationKey;
  dedupeKey: string;
  parentId: string | null;
  leadId?: string | undefined;
  phoneE164: string;
  templateName: string;
  templateLanguage: string;
  params: string[];
  /** Values we have no data for: the message is stored as failed with this reason, not sent. */
  missing?: string[] | undefined;
}

export interface ClaimedEvent {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: Date;
}

export interface WhatsappAutomationRepository {
  list(): Promise<WhatsappAutomation[]>;
  find(key: WhatsappAutomationKey): Promise<WhatsappAutomation | null>;
  update(key: WhatsappAutomationKey, change: AutomationChange): Promise<WhatsappAutomation>;
  /**
   * Takes up to `limit` events of these types created since `since` that no automation pass has handled, and marks
   * them handled. Call inside a transaction: if the messages are not queued, the marks roll back too.
   */
  claimEvents(types: string[], since: Date, limit: number): Promise<ClaimedEvent[]>;
  payment(id: string): Promise<PaymentContext | null>;
  enrolment(id: string): Promise<EnrolmentContext | null>;
  kids(childIds: string[]): Promise<Map<string, KidContext>>;
  demo(id: string): Promise<DemoContext | null>;
  /** The kids of this parent, then their enquiries not yet joined, newest first. */
  peopleOfPhone(phoneE164: string): Promise<PersonOfPhone[]>;
  /**
   * Queues the messages; one already queued under the same dedupe key is skipped. Returns how many new ones will be sent.
   * One with missing values is stored as failed under its own key, so it can still go once the data is there.
   */
  enqueue(messages: AutomationMessage[], at: Date): Promise<number>;
  /** Messages per automation and status since a time. */
  stats(since: Date): Promise<{ automation: WhatsappAutomationKey; status: WhatsappMessageStatus; count: number }[]>;
}

const guardianSelect = {
  where: { isPrimary: true },
  select: { parent: { select: { id: true, fullName: true, phoneE164: true, whatsappOptIn: true, whatsappMarketingOptIn: true } } },
} as const;

const kidName = (c: { firstName: string; lastName: string | null }) => c.firstName;

export class PrismaWhatsappAutomationRepository implements WhatsappAutomationRepository {
  constructor(private readonly db: DbClient) {}

  list(): Promise<WhatsappAutomation[]> {
    return this.db.whatsappAutomation.findMany();
  }

  find(key: WhatsappAutomationKey): Promise<WhatsappAutomation | null> {
    return this.db.whatsappAutomation.findUnique({ where: { key } });
  }

  update(key: WhatsappAutomationKey, c: AutomationChange): Promise<WhatsappAutomation> {
    return this.db.whatsappAutomation.update({ where: { key }, data: { ...c, params: c.params as unknown as Prisma.InputJsonValue } });
  }

  async claimEvents(types: string[], since: Date, limit: number): Promise<ClaimedEvent[]> {
    const rows = await this.db.$queryRaw<ClaimedEvent[]>`
      SELECT e.id, e.type, e.payload, e.created_at AS "createdAt"
        FROM domain_events e
       WHERE e.type = ANY(${types}::text[]) AND e.created_at >= ${since}
         AND NOT EXISTS (SELECT 1 FROM whatsapp_automation_events h WHERE h.event_id = e.id)
       ORDER BY e.created_at, e.id
       LIMIT ${limit}`;
    if (rows.length === 0) return [];
    // A second process that picked the same rows inserts nothing for them (it waits for us, then sees the conflict).
    const won = await this.db.$queryRaw<{ eventId: string }[]>`
      INSERT INTO whatsapp_automation_events (event_id)
      SELECT unnest(${rows.map((r) => r.id)}::uuid[])
      ON CONFLICT (event_id) DO NOTHING
      RETURNING event_id AS "eventId"`;
    const mine = new Set(won.map((w) => w.eventId));
    return rows.filter((r) => mine.has(r.id));
  }

  async payment(id: string): Promise<PaymentContext | null> {
    const p = await this.db.payment.findUnique({
      where: { id },
      select: {
        id: true, status: true, receiptNo: true, amountInr: true, planName: true, programName: true, periodFrom: true, periodTo: true, paidOn: true, childId: true, programId: true,
        child: { select: { firstName: true, lastName: true, guardianships: guardianSelect } },
      },
    });
    if (!p) return null;
    // The start of the plan this payment is for: the kid's newest pack of that program.
    const pack = await this.db.enrolment.findFirst({ where: { childId: p.childId, ...(p.programId ? { programId: p.programId } : {}) }, orderBy: { startDate: 'desc' }, select: { startDate: true } });
    return {
      startDate: pack?.startDate ?? null,
      id: p.id, status: p.status, receiptNo: p.receiptNo, amountInr: p.amountInr, paidFor: p.planName ?? p.programName, periodFrom: p.periodFrom, periodTo: p.periodTo,
      paidOn: p.paidOn, childId: p.childId, kidName: kidName(p.child), parents: p.child.guardianships.map((g) => g.parent),
    };
  }

  async enrolment(id: string): Promise<EnrolmentContext | null> {
    const e = await this.db.enrolment.findUnique({
      where: { id },
      select: {
        id: true, status: true, childId: true, firstSessionDate: true,
        program: { select: { name: true } },
        batch: { select: { name: true, daysOfWeek: true, startTime: true, center: { select: { name: true } } } },
        child: { select: { firstName: true, lastName: true, guardianships: guardianSelect } },
      },
    });
    if (!e) return null;
    return {
      id: e.id, status: e.status, childId: e.childId, kidName: kidName(e.child), programName: e.program.name, batchName: e.batch.name, centerName: e.batch.center.name,
      daysOfWeek: e.batch.daysOfWeek, startTime: e.batch.startTime, firstSessionDate: e.firstSessionDate, parents: e.child.guardianships.map((g) => g.parent),
    };
  }

  async kids(childIds: string[]): Promise<Map<string, KidContext>> {
    if (childIds.length === 0) return new Map();
    const rows = await this.db.child.findMany({ where: { id: { in: childIds } }, select: { id: true, firstName: true, lastName: true, guardianships: guardianSelect } });
    return new Map(rows.map((c) => [c.id, { childId: c.id, kidName: kidName(c), parents: c.guardianships.map((g) => g.parent) }]));
  }

  async demo(id: string): Promise<DemoContext | null> {
    const d = await this.db.demoBooking.findUnique({
      where: { id },
      select: {
        id: true, status: true, childName: true, demoDate: true, startTime: true,
        program: { select: { name: true } },
        center: { select: { name: true } },
        lead: { select: { id: true, parentName: true, phoneE164: true, whatsappConsentAt: true, whatsappMarketingConsentAt: true } },
      },
    });
    if (!d) return null;
    const l = d.lead;
    return {
      id: d.id, booked: d.status === 'BOOKED', leadId: l.id, kidName: d.childName, programName: d.program.name, centerName: d.center.name, demoDate: d.demoDate, startTime: d.startTime,
      contact: { id: l.id, fullName: l.parentName, phoneE164: l.phoneE164, whatsappOptIn: !!l.whatsappConsentAt, whatsappMarketingOptIn: !!l.whatsappMarketingConsentAt },
    };
  }

  async peopleOfPhone(phoneE164: string): Promise<PersonOfPhone[]> {
    const [parent, leads] = await Promise.all([
      this.db.parent.findUnique({
        where: { phoneE164 },
        select: {
          fullName: true,
          guardianships: {
            where: { child: { status: 'ACTIVE' } },
            orderBy: { child: { firstName: 'asc' } },
            select: {
              child: {
                select: {
                  firstName: true, lastName: true,
                  enrolments: {
                    where: { status: { in: ['ACTIVE', 'PENDING'] } }, orderBy: [{ startDate: 'desc' }, { id: 'desc' }], take: 1,
                    select: { startDate: true, firstSessionDate: true, program: { select: { name: true } }, batch: { select: { name: true, daysOfWeek: true, startTime: true, center: { select: { name: true } } } } },
                  },
                  payments: { where: { status: 'PAID' }, orderBy: [{ paidOn: 'desc' }, { id: 'desc' }], select: { receiptNo: true, amountInr: true, planName: true, programName: true, periodFrom: true, periodTo: true, paidOn: true } },
                },
              },
            },
          },
        },
      }),
      this.db.lead.findMany({
        where: { phoneE164, stage: { not: 'CONVERTED' } },
        orderBy: { createdAt: 'desc' },
        select: {
          parentName: true, childName: true, program: { select: { name: true } }, center: { select: { name: true } },
          demos: { where: { status: 'BOOKED' }, orderBy: { demoDate: 'desc' }, take: 1, select: { demoDate: true, startTime: true, program: { select: { name: true } }, center: { select: { name: true } } } },
        },
      }),
    ]);
    const kids = (parent?.guardianships ?? []).map(({ child }): PersonOfPhone => {
      const e = child.enrolments[0];
      const p = child.payments[0];
      return {
        name: kidName(child), enquiry: false, parentName: parent!.fullName, programName: e?.program.name ?? null, centerName: e?.batch.center.name ?? null,
        enrolment: e ? { batchName: e.batch.name, daysOfWeek: e.batch.daysOfWeek, startTime: e.batch.startTime, startDate: e.startDate, firstSessionDate: e.firstSessionDate } : null,
        payment: p ? { receiptNo: p.receiptNo, amountInr: p.amountInr, paidFor: p.planName ?? p.programName, periodFrom: p.periodFrom, periodTo: p.periodTo, paidOn: p.paidOn } : null,
        paidTo: child.payments.reduce<Date | null>((last, x) => (!last || x.periodTo > last ? x.periodTo : last), null),
        demo: null,
      };
    });
    const enquiries = leads.map((l): PersonOfPhone => {
      const d = l.demos[0];
      return {
        name: l.childName ?? '', enquiry: true, parentName: l.parentName, programName: (d?.program ?? l.program)?.name ?? null, centerName: (d?.center ?? l.center)?.name ?? null,
        enrolment: null, payment: null, paidTo: null, demo: d ? { demoDate: d.demoDate, startTime: d.startTime } : null,
      };
    });
    return [...kids, ...enquiries];
  }

  async enqueue(messages: AutomationMessage[], at: Date): Promise<number> {
    const rows = (list: AutomationMessage[]) =>
      list.map((m) => ({
        direction: 'OUTBOUND' as const,
        ...(m.missing ? { status: 'FAILED' as const, failedAt: at, errorCode: MISSING_DATA, errorText: missingText(m.missing) } : { status: 'QUEUED' as const }),
        kind: 'TEMPLATE' as const,
        automation: m.automation,
        phoneE164: m.phoneE164,
        parentId: m.parentId,
        leadId: m.leadId,
        templateName: m.templateName,
        templateLanguage: m.templateLanguage,
        params: m.params,
        dedupeKey: m.missing ? `${m.dedupeKey}:blocked` : m.dedupeKey,
        createdAt: at,
        nextAttemptAt: at,
      }));
    const blocked = messages.filter((m) => m.missing);
    const sendable = messages.filter((m) => !m.missing);
    if (blocked.length > 0) await this.db.whatsappMessage.createMany({ data: rows(blocked), skipDuplicates: true });
    if (sendable.length === 0) return 0;
    return (await this.db.whatsappMessage.createMany({ data: rows(sendable), skipDuplicates: true })).count;
  }

  async stats(since: Date): Promise<{ automation: WhatsappAutomationKey; status: WhatsappMessageStatus; count: number }[]> {
    const rows = await this.db.whatsappMessage.groupBy({ by: ['automation', 'status'], where: { automation: { not: null }, createdAt: { gte: since } }, _count: true });
    return rows.filter((r) => r.automation).map((r) => ({ automation: r.automation!, status: r.status, count: r._count }));
  }
}
