import { Prisma, type Gender, type LeadActivityType, type LeadSource, type LeadStage } from '@prisma/client';
import type { Page, PaginationQuery } from '../../core/pagination.js';
import type { DbClient } from '../../lib/prisma.js';
import { dateToIso, isoToDate } from '../../lib/time-ist.js';
import { OPEN_STAGES, staleCutoff } from './lead-rules.js';

export interface Lead {
  id: string;
  /** `ENQ-0001` */
  code: string;
  source: LeadSource;
  sourceRef: string | null;
  parentName: string;
  phoneE164: string;
  email: string | null;
  childName: string | null;
  childAgeMonths: number | null;
  /** `YYYY-MM-DD` */
  childDob: string | null;
  childGender: Gender | null;
  programInterestId: string | null;
  programName: string | null;
  preferredCenterId: string | null;
  centerName: string | null;
  stage: LeadStage;
  priorityFlag: boolean;
  lastResponseAt: Date;
  lostReason: string | null;
  closedReason: string | null;
  consentAt: Date | null;
  whatsappConsentAt: Date | null;
  whatsappMarketingConsentAt: Date | null;
  notes: string | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface LeadActivity {
  id: string;
  leadId: string;
  type: LeadActivityType;
  body: string | null;
  countsAsResponse: boolean;
  actorUserId: string | null;
  occurredAt: Date;
}

export interface NewLead {
  code: string;
  source: LeadSource;
  sourceRef?: string | null | undefined;
  parentName: string;
  phoneE164: string;
  email?: string | null | undefined;
  childName?: string | null | undefined;
  childAgeMonths?: number | null | undefined;
  childDob?: string | null | undefined;
  childGender?: Gender | null | undefined;
  programInterestId?: string | null | undefined;
  preferredCenterId?: string | null | undefined;
  priorityFlag: boolean;
  lastResponseAt: Date;
  consentAt?: Date | null | undefined;
  whatsappConsentAt?: Date | null | undefined;
  whatsappMarketingConsentAt?: Date | null | undefined;
  notes?: string | null | undefined;
  createdBy?: string | null | undefined;
}

export type LeadEdit = Partial<
  Pick<NewLead, 'parentName' | 'email' | 'childName' | 'childAgeMonths' | 'childDob' | 'childGender' | 'programInterestId' | 'preferredCenterId' | 'notes'>
>;

/** When the parent agreed to each kind of WhatsApp message; null = not (or no longer). */
export type LeadWhatsappConsent = Pick<NewLead, 'whatsappConsentAt' | 'whatsappMarketingConsentAt'>;

/** Fields a stage change may set in one write. */
export interface StageChange {
  stage: LeadStage;
  lostReason?: string | null;
  closedReason?: string | null;
  lastResponseAt?: Date;
  priorityFlag?: boolean;
}

export interface LeadFilter extends PaginationQuery {
  stage?: LeadStage | undefined;
  source?: LeadSource | undefined;
  /** `stale` = open and no response for 14 days (derived, L-05). `active` = open and not stale. */
  status?: 'active' | 'stale' | undefined;
  priority?: boolean | undefined;
  centerId?: string | undefined;
  programId?: string | undefined;
  q?: string | undefined;
  now: Date;
}

export interface LeadCounts {
  total: number;
  open: number;
  stale: number;
  priority: number;
  byStage: Record<LeadStage, number>;
}

export interface LeadRepository {
  list(filter: LeadFilter): Promise<Page<Lead>>;
  counts(now: Date): Promise<LeadCounts>;
  findById(id: string): Promise<Lead | null>;
  /** The open lead of this phone for this child (siblings share a phone, so the child name tells them apart). */
  findOpenByPhone(phoneE164: string, childName?: string | null): Promise<Lead | null>;
  create(input: NewLead): Promise<Lead>;
  /** Next number of a named counter, taken inside the creating transaction (never reused). */
  nextSequence(name: string): Promise<number>;
  /** Optimistic edit (L-10): returns null when `version` no longer matches. */
  edit(id: string, version: number, changes: LeadEdit & LeadWhatsappConsent): Promise<Lead | null>;
  /** Records WhatsApp consent given now. Never takes it away, and an earlier date stays. */
  grantWhatsappConsent(id: string, granted: { utility: boolean; marketing: boolean }, at: Date): Promise<void>;
  /** Fills fields that are still empty (merge of a repeated web enquiry, L-03). */
  fillMissing(id: string, changes: LeadEdit): Promise<void>;
  applyStage(id: string, change: StageChange): Promise<Lead>;
  touchResponse(id: string, at: Date, clearPriority?: boolean): Promise<void>;
  addActivity(input: Omit<LeadActivity, 'id' | 'occurredAt'> & { occurredAt?: Date }): Promise<LeadActivity>;
  listActivities(leadId: string): Promise<LeadActivity[]>;
  /** Open leads whose last response is at or before `cutoff` (nightly lost job, L-06). */
  findDueForLost(cutoff: Date, limit: number): Promise<Lead[]>;
}

const include = { program: { select: { name: true } }, center: { select: { name: true } } } as const;
type LeadRow = Prisma.LeadGetPayload<{ include: typeof include }>;

function toLead(row: LeadRow): Lead {
  const { program, center, childDob, ...rest } = row;
  return { ...rest, childDob: childDob ? dateToIso(childDob) : null, programName: program?.name ?? null, centerName: center?.name ?? null };
}

const STAGES: LeadStage[] = ['NEW', 'CONTACTED', 'DEMO_REQUESTED', 'DEMO_ATTENDED', 'DEMO_NO_SHOW', 'CONVERTED', 'LOST', 'CLOSED'];

export class PrismaLeadRepository implements LeadRepository {
  constructor(private readonly db: DbClient) {}

  async list(filter: LeadFilter): Promise<Page<Lead>> {
    const { page, limit, stage, source, status, priority, centerId, programId, q, now } = filter;
    const cutoff = staleCutoff(now);
    const and: Prisma.LeadWhereInput[] = [];
    if (status === 'stale') and.push({ stage: { in: [...OPEN_STAGES] }, lastResponseAt: { lte: cutoff } });
    if (status === 'active') and.push({ stage: { in: [...OPEN_STAGES] }, lastResponseAt: { gt: cutoff } });
    if (q) {
      const digits = q.replace(/\D/g, '');
      and.push({
        OR: [
          { parentName: { contains: q, mode: 'insensitive' } },
          { childName: { contains: q, mode: 'insensitive' } },
          ...(digits.length >= 4 ? [{ phoneE164: { contains: digits } }] : []),
        ],
      });
    }
    const where: Prisma.LeadWhereInput = {
      ...(stage ? { stage } : {}),
      ...(source ? { source } : {}),
      ...(priority !== undefined ? { priorityFlag: priority } : {}),
      ...(centerId ? { preferredCenterId: centerId } : {}),
      ...(programId ? { programInterestId: programId } : {}),
      ...(and.length ? { AND: and } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.lead.findMany({
        where,
        include,
        orderBy: [{ priorityFlag: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.db.lead.count({ where }),
    ]);
    return { items: rows.map(toLead), total, page, limit };
  }

  async counts(now: Date): Promise<LeadCounts> {
    const open = { stage: { in: [...OPEN_STAGES] } };
    const [grouped, stale, priority] = await Promise.all([
      this.db.lead.groupBy({ by: ['stage'], _count: { _all: true } }),
      this.db.lead.count({ where: { ...open, lastResponseAt: { lte: staleCutoff(now) } } }),
      this.db.lead.count({ where: { ...open, priorityFlag: true } }),
    ]);
    const byStage = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<LeadStage, number>;
    for (const g of grouped) byStage[g.stage] = g._count._all;
    const total = STAGES.reduce((sum, s) => sum + byStage[s], 0);
    return { total, open: OPEN_STAGES.reduce((sum, s) => sum + byStage[s], 0), stale, priority, byStage };
  }

  async nextSequence(name: string): Promise<number> {
    const rows = await this.db.$queryRaw<{ value: number }[]>`
      INSERT INTO id_sequences (name, value) VALUES (${name}, 1)
      ON CONFLICT (name) DO UPDATE SET value = id_sequences.value + 1
      RETURNING value`;
    return rows[0]!.value;
  }

  async findById(id: string): Promise<Lead | null> {
    const row = await this.db.lead.findUnique({ where: { id }, include });
    return row ? toLead(row) : null;
  }

  async findOpenByPhone(phoneE164: string, childName?: string | null): Promise<Lead | null> {
    const child = childName?.trim();
    const row = await this.db.lead.findFirst({
      where: {
        phoneE164,
        stage: { in: [...OPEN_STAGES] },
        // Same rule as the unique index: names are compared ignoring case and surrounding spaces; no name matches no name.
        ...(child ? { childName: { equals: child, mode: 'insensitive' } } : { OR: [{ childName: null }, { childName: '' }] }),
      },
      include,
    });
    return row ? toLead(row) : null;
  }

  async create(input: NewLead): Promise<Lead> {
    const row = await this.db.lead.create({
      data: {
        code: input.code,
        source: input.source,
        sourceRef: input.sourceRef ?? null,
        parentName: input.parentName,
        phoneE164: input.phoneE164,
        email: input.email ?? null,
        childName: input.childName ?? null,
        childAgeMonths: input.childAgeMonths ?? null,
        childDob: input.childDob ? isoToDate(input.childDob) : null,
        childGender: input.childGender ?? null,
        programInterestId: input.programInterestId ?? null,
        preferredCenterId: input.preferredCenterId ?? null,
        priorityFlag: input.priorityFlag,
        lastResponseAt: input.lastResponseAt,
        consentAt: input.consentAt ?? null,
        whatsappConsentAt: input.whatsappConsentAt ?? null,
        whatsappMarketingConsentAt: input.whatsappMarketingConsentAt ?? null,
        notes: input.notes ?? null,
        createdBy: input.createdBy ?? null,
      },
      include,
    });
    return toLead(row);
  }

  async grantWhatsappConsent(id: string, granted: { utility: boolean; marketing: boolean }, at: Date): Promise<void> {
    if (granted.utility) await this.db.lead.updateMany({ where: { id, whatsappConsentAt: null }, data: { whatsappConsentAt: at } });
    if (granted.marketing) await this.db.lead.updateMany({ where: { id, whatsappMarketingConsentAt: null }, data: { whatsappMarketingConsentAt: at } });
  }

  async edit(id: string, version: number, changes: LeadEdit & LeadWhatsappConsent): Promise<Lead | null> {
    const { count } = await this.db.lead.updateMany({
      where: { id, version },
      data: { ...changes, ...(changes.childDob !== undefined ? { childDob: changes.childDob ? isoToDate(changes.childDob) : null } : {}), version: { increment: 1 } },
    });
    return count === 0 ? null : this.findById(id);
  }

  async fillMissing(id: string, changes: LeadEdit): Promise<void> {
    const current = await this.db.lead.findUnique({ where: { id } });
    if (!current) return;
    const data: LeadEdit = {};
    for (const key of ['email', 'childName', 'childAgeMonths', 'childGender', 'programInterestId', 'preferredCenterId'] as const) {
      if (current[key] === null && changes[key] !== undefined && changes[key] !== null) Object.assign(data, { [key]: changes[key] });
    }
    if (current.childDob === null && changes.childDob) Object.assign(data, { childDob: changes.childDob });
    if (Object.keys(data).length > 0) {
      const { childDob, ...rest } = data;
      await this.db.lead.update({ where: { id }, data: { ...rest, ...(childDob ? { childDob: isoToDate(childDob) } : {}) } });
    }
  }

  async applyStage(id: string, change: StageChange): Promise<Lead> {
    const row = await this.db.lead.update({
      where: { id },
      data: {
        stage: change.stage,
        lostReason: change.stage === 'LOST' ? (change.lostReason ?? null) : null,
        closedReason: change.stage === 'CLOSED' ? (change.closedReason ?? null) : null,
        ...(change.lastResponseAt ? { lastResponseAt: change.lastResponseAt } : {}),
        ...(change.priorityFlag !== undefined ? { priorityFlag: change.priorityFlag } : {}),
        version: { increment: 1 },
      },
      include,
    });
    return toLead(row);
  }

  async touchResponse(id: string, at: Date, clearPriority = false): Promise<void> {
    await this.db.lead.update({
      where: { id },
      data: { lastResponseAt: at, ...(clearPriority ? { priorityFlag: false } : {}), version: { increment: 1 } },
    });
  }

  async addActivity(input: Omit<LeadActivity, 'id' | 'occurredAt'> & { occurredAt?: Date }): Promise<LeadActivity> {
    return this.db.leadActivity.create({
      data: {
        leadId: input.leadId,
        type: input.type,
        body: input.body,
        countsAsResponse: input.countsAsResponse,
        actorUserId: input.actorUserId,
        ...(input.occurredAt ? { occurredAt: input.occurredAt } : {}),
      },
    });
  }

  listActivities(leadId: string): Promise<LeadActivity[]> {
    return this.db.leadActivity.findMany({ where: { leadId }, orderBy: { occurredAt: 'desc' } });
  }

  async findDueForLost(cutoff: Date, limit: number): Promise<Lead[]> {
    const rows = await this.db.lead.findMany({
      where: { stage: { in: [...OPEN_STAGES] }, lastResponseAt: { lte: cutoff } },
      include,
      orderBy: { lastResponseAt: 'asc' },
      take: limit,
    });
    return rows.map(toLead);
  }
}
