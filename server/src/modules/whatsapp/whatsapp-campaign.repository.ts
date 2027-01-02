import { Prisma, type WhatsappCampaign, type WhatsappMessageStatus, type WhatsappTemplate } from '@prisma/client';
import type { DbClient } from '../../lib/prisma.js';
import { MISSING_DATA, missingText } from './whatsapp-variables.js';

export type { WhatsappCampaign, WhatsappTemplate };

export type KidStatusFilter = 'ACTIVE' | 'PENDING' | 'ALL';

/** Who a campaign goes to, as the Admin picked it. Empty ids mean "all". */
export interface AudienceFilter {
  centerId?: string | undefined;
  programId?: string | undefined;
  batchId?: string | undefined;
  kidStatus: KidStatusFilter;
  fee?: 'not_paid' | 'overdue' | 'renewal' | undefined;
  /** Only these parents (a "send again" campaign). Never taken from the client. */
  parentIds?: string[] | undefined;
  /** With `parentIds` of a one-per-kid campaign: only these kids are sent again. Never taken from the client. */
  childIds?: string[] | undefined;
  /** One message per kid instead of one per parent. */
  perKid?: boolean | undefined;
  /** The offer a marketing campaign announces. */
  offerId?: string | undefined;
}

export type RetargetTarget = 'FAILED' | 'NOT_READ' | 'NOT_REPLIED';

/** One enrolled kid with the primary guardian a message would go to. */
export interface AudienceKid {
  childId: string;
  firstName: string;
  programName: string;
  batchName: string;
  centerName: string;
  parent: { id: string; fullName: string; phoneE164: string; whatsappOptIn: boolean; whatsappMarketingOptIn: boolean; whatsappCampaignsPausedAt: Date | null };
}

export interface NewTemplate {
  metaId: string | null;
  name: string;
  language: string;
  category: string;
  status: WhatsappTemplate['status'];
  body: string;
  paramCount: number;
  rejectedReason: string | null;
  unsupportedReason: string | null;
}

export interface NewCampaign {
  name: string;
  audience: AudienceFilter;
  audienceLabel: string;
  templateName: string;
  templateLanguage: string;
  params: { source: string; text?: string | undefined }[];
  scheduledAt: Date;
  media?: { key: string; type: string; name: string } | undefined;
  retargetOfId?: string | undefined;
  retargetTarget?: RetargetTarget | undefined;
  createdBy: string;
  at: Date;
}

export interface CampaignMessage {
  phoneE164: string;
  parentId: string;
  childId?: string | undefined;
  params: string[];
  /** Values we have no data for: the message is stored as failed with this reason, not sent. */
  missing?: string[] | undefined;
}

export type MessageCounts = Partial<Record<'QUEUED' | 'SENDING' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED' | 'REPLIED', number>>;

/** Meta 131050: the person stopped marketing messages from this business. */
export const MARKETING_STOPPED_CODE = '131050';
/** A parent's message within this long after ours counts as a reply to it. */
const REPLY_WINDOW = '7 days';

export interface CampaignRecipient {
  messageId: string;
  parentId: string | null;
  parentName: string | null;
  phoneE164: string;
  status: WhatsappMessageStatus;
  errorText: string | null;
  sentAt: Date | null;
  deliveredAt: Date | null;
  readAt: Date | null;
  failedAt: Date | null;
  repliedAt: Date | null;
  campaignsPaused: boolean;
}

export interface WhatsappCampaignRepository {
  templates(): Promise<WhatsappTemplate[]>;
  findTemplate(name: string, language: string): Promise<WhatsappTemplate | null>;
  /** Makes the stored list exactly `rows` (Meta's list is the truth). */
  replaceTemplates(rows: NewTemplate[], at: Date): Promise<void>;
  saveTemplateParams(id: string, params: object[], media?: { key: string; type: string; name: string }): Promise<void>;

  audienceKids(filter: AudienceFilter, today: Date): Promise<AudienceKid[]>;
  /** The names behind the filter ids, for the audience label. */
  filterNames(filter: AudienceFilter): Promise<{ center: string | null; program: string | null; batch: string | null }>;

  create(campaign: NewCampaign): Promise<WhatsappCampaign>;
  findById(id: string): Promise<WhatsappCampaign | null>;
  list(limit: number): Promise<WhatsappCampaign[]>;
  /** Messages by status per campaign, plus REPLIED: recipients who wrote to us within 7 days of our message. */
  counts(ids: string[]): Promise<Map<string, MessageCounts>>;
  recipients(campaignId: string): Promise<CampaignRecipient[]>;
  /** Of these numbers, the ones that told WhatsApp to stop our marketing messages. */
  marketingStopped(phones: string[]): Promise<Set<string>>;
  /** Scheduled campaigns whose time has come, oldest first. */
  due(now: Date, limit: number): Promise<{ id: string; scheduledAt: Date }[]>;
  /** SCHEDULED or PAUSED → STARTED. False when someone else started or cancelled it first. */
  markStarted(id: string, at: Date): Promise<boolean>;
  /** SCHEDULED → PAUSED, with the reason shown to the Admin. */
  markPaused(id: string, reason: string): Promise<boolean>;
  /** The parents of a sent campaign to send again to. */
  retargetParents(campaignId: string, target: RetargetTarget): Promise<{ parentId: string; childId: string | null }[]>;
  parentExists(parentId: string): Promise<{ id: string; whatsappCampaignsPausedAt: Date | null } | null>;
  setCampaignsPaused(parentId: string, pausedAt: Date | null, by: string | null): Promise<void>;
  /** Queues one template message per parent and records the counts. */
  queueMessages(campaign: WhatsappCampaign, messages: CampaignMessage[], skipped: number, createdBy: string, at: Date): Promise<void>;
  cancel(id: string, by: string, at: Date): Promise<boolean>;
  /** Messages of a cancelled campaign not yet handed to Meta: failed, never sent. */
  failQueued(campaignId: string, at: Date): Promise<number>;
}

export class PrismaWhatsappCampaignRepository implements WhatsappCampaignRepository {
  constructor(private readonly db: DbClient) {}

  templates(): Promise<WhatsappTemplate[]> {
    return this.db.whatsappTemplate.findMany({ orderBy: [{ name: 'asc' }, { language: 'asc' }] });
  }

  findTemplate(name: string, language: string): Promise<WhatsappTemplate | null> {
    return this.db.whatsappTemplate.findUnique({ where: { name_language: { name, language } } });
  }

  async replaceTemplates(rows: NewTemplate[], at: Date): Promise<void> {
    for (const t of rows) {
      const where = { name_language: { name: t.name, language: t.language } };
      const old = await this.db.whatsappTemplate.findUnique({ where, select: { body: true, unsupportedReason: true } });
      // Saved values belong to the text they were chosen for.
      const reset = old && old.body !== t.body ? { params: Prisma.DbNull } : {};
      // A saved file belongs to the kind of header it was chosen for.
      const drop = old && old.unsupportedReason !== t.unsupportedReason ? { mediaKey: null, mediaType: null, mediaName: null } : {};
      await this.db.whatsappTemplate.upsert({ where, create: { ...t, syncedAt: at }, update: { ...t, ...reset, ...drop, syncedAt: at } });
    }
    await this.db.whatsappTemplate.deleteMany({ where: { syncedAt: { lt: at } } });
  }

  async saveTemplateParams(id: string, params: object[], media?: { key: string; type: string; name: string }): Promise<void> {
    const file = media ? { mediaKey: media.key, mediaType: media.type, mediaName: media.name } : {};
    await this.db.whatsappTemplate.update({ where: { id }, data: { params: params as Prisma.InputJsonValue, ...file } });
  }

  async audienceKids(f: AudienceFilter, today: Date): Promise<AudienceKid[]> {
    const statuses = f.kidStatus === 'ALL' ? (['ACTIVE', 'PENDING'] as const) : ([f.kidStatus] as const);
    const rows = await this.db.enrolment.findMany({
      where: {
        status: { in: [...statuses] },
        endDate: { gte: today },
        child: { status: 'ACTIVE' },
        ...(f.batchId ? { batchId: f.batchId } : {}),
        ...(f.programId ? { programId: f.programId } : {}),
        ...(f.centerId ? { batch: { centerId: f.centerId } } : {}),
      },
      select: {
        childId: true,
        child: {
          select: {
            firstName: true,
            guardianships: {
              where: { isPrimary: true, ...(f.parentIds ? { parentId: { in: f.parentIds } } : {}) },
              select: { parent: { select: { id: true, fullName: true, phoneE164: true, whatsappOptIn: true, whatsappMarketingOptIn: true, whatsappCampaignsPausedAt: true } } },
            },
          },
        },
        program: { select: { name: true } },
        batch: { select: { name: true, center: { select: { name: true } } } },
      },
      orderBy: [{ child: { firstName: 'asc' } }, { childId: 'asc' }],
    });
    const out: AudienceKid[] = [];
    for (const r of rows) {
      for (const g of r.child.guardianships) {
        out.push({ childId: r.childId, firstName: r.child.firstName, programName: r.program.name, batchName: r.batch.name, centerName: r.batch.center.name, parent: g.parent });
      }
    }
    return out;
  }

  async filterNames(f: AudienceFilter): Promise<{ center: string | null; program: string | null; batch: string | null }> {
    const [center, program, batch] = await Promise.all([
      f.centerId ? this.db.center.findUnique({ where: { id: f.centerId }, select: { name: true } }) : null,
      f.programId ? this.db.program.findUnique({ where: { id: f.programId }, select: { name: true } }) : null,
      f.batchId ? this.db.batch.findUnique({ where: { id: f.batchId }, select: { name: true } }) : null,
    ]);
    return { center: center?.name ?? null, program: program?.name ?? null, batch: batch?.name ?? null };
  }

  create(c: NewCampaign): Promise<WhatsappCampaign> {
    return this.db.whatsappCampaign.create({
      data: {
        name: c.name,
        audience: c.audience as unknown as Prisma.InputJsonValue,
        audienceLabel: c.audienceLabel,
        templateName: c.templateName,
        templateLanguage: c.templateLanguage,
        params: c.params as unknown as Prisma.InputJsonValue,
        scheduledAt: c.scheduledAt,
        mediaKey: c.media?.key ?? null,
        mediaType: c.media?.type ?? null,
        mediaName: c.media?.name ?? null,
        retargetOfId: c.retargetOfId ?? null,
        retargetTarget: c.retargetTarget ?? null,
        createdBy: c.createdBy,
        createdAt: c.at,
      },
    });
  }

  findById(id: string): Promise<WhatsappCampaign | null> {
    return this.db.whatsappCampaign.findUnique({ where: { id } });
  }

  list(limit: number): Promise<WhatsappCampaign[]> {
    return this.db.whatsappCampaign.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit });
  }

  async counts(ids: string[]): Promise<Map<string, MessageCounts>> {
    const out = new Map<string, MessageCounts>();
    if (ids.length === 0) return out;
    const rows = await this.db.whatsappMessage.groupBy({ by: ['campaignId', 'status'], where: { campaignId: { in: ids } }, _count: true });
    for (const r of rows) {
      if (!r.campaignId) continue;
      const c = out.get(r.campaignId) ?? {};
      c[r.status as keyof MessageCounts] = r._count;
      out.set(r.campaignId, c);
    }
    const replied = await this.db.$queryRaw<{ campaignId: string; n: number }[]>`
      SELECT m.campaign_id AS "campaignId", COUNT(DISTINCT m.phone_e164)::int AS n
        FROM whatsapp_messages m
       WHERE m.campaign_id = ANY(${ids}::uuid[]) AND m.sent_at IS NOT NULL
         AND EXISTS (SELECT 1 FROM whatsapp_messages i
                      WHERE i.direction = 'INBOUND' AND i.phone_e164 = m.phone_e164
                        AND i.created_at >= m.sent_at AND i.created_at < m.sent_at + ${REPLY_WINDOW}::interval)
       GROUP BY m.campaign_id`;
    for (const r of replied) out.set(r.campaignId, { ...(out.get(r.campaignId) ?? {}), REPLIED: r.n });
    return out;
  }

  async recipients(campaignId: string): Promise<CampaignRecipient[]> {
    return this.db.$queryRaw<CampaignRecipient[]>`
      SELECT m.id AS "messageId", m.parent_id AS "parentId", p.full_name AS "parentName", m.phone_e164 AS "phoneE164",
             m.status::text AS status, m.error_text AS "errorText", m.sent_at AS "sentAt", m.delivered_at AS "deliveredAt",
             m.read_at AS "readAt", m.failed_at AS "failedAt",
             (SELECT MIN(i.created_at) FROM whatsapp_messages i
               WHERE i.direction = 'INBOUND' AND i.phone_e164 = m.phone_e164 AND m.sent_at IS NOT NULL
                 AND i.created_at >= m.sent_at AND i.created_at < m.sent_at + ${REPLY_WINDOW}::interval) AS "repliedAt",
             (p.whatsapp_campaigns_paused_at IS NOT NULL) AS "campaignsPaused"
        FROM whatsapp_messages m
        LEFT JOIN parents p ON p.id = m.parent_id
       WHERE m.campaign_id = ${campaignId}::uuid
       ORDER BY p.full_name NULLS LAST, m.phone_e164`;
  }

  async marketingStopped(phones: string[]): Promise<Set<string>> {
    if (phones.length === 0) return new Set();
    const rows = await this.db.whatsappMessage.findMany({ where: { errorCode: MARKETING_STOPPED_CODE, phoneE164: { in: phones } }, distinct: ['phoneE164'], select: { phoneE164: true } });
    return new Set(rows.map((r) => r.phoneE164));
  }

  due(now: Date, limit: number): Promise<{ id: string; scheduledAt: Date }[]> {
    return this.db.whatsappCampaign.findMany({ where: { status: 'SCHEDULED', scheduledAt: { lte: now } }, orderBy: { scheduledAt: 'asc' }, take: limit, select: { id: true, scheduledAt: true } });
  }

  async markStarted(id: string, at: Date): Promise<boolean> {
    const r = await this.db.whatsappCampaign.updateMany({ where: { id, status: { in: ['SCHEDULED', 'PAUSED'] } }, data: { status: 'STARTED', startedAt: at, pausedReason: null } });
    return r.count === 1;
  }

  async markPaused(id: string, reason: string): Promise<boolean> {
    const r = await this.db.whatsappCampaign.updateMany({ where: { id, status: 'SCHEDULED' }, data: { status: 'PAUSED', pausedReason: reason } });
    return r.count === 1;
  }

  async retargetParents(campaignId: string, target: RetargetTarget): Promise<{ parentId: string; childId: string | null }[]> {
    // The kid of a one-per-kid message is the last part of its dedupe key: campaign:<id>:<parent>:<kid>.
    return this.db.$queryRaw<{ parentId: string; childId: string | null }[]>`
      SELECT DISTINCT m.parent_id AS "parentId", NULLIF(split_part(m.dedupe_key, ':', 4), '') AS "childId"
        FROM whatsapp_messages m
       WHERE m.campaign_id = ${campaignId}::uuid AND m.parent_id IS NOT NULL
         AND CASE ${target}
               WHEN 'FAILED' THEN m.status = 'FAILED' AND COALESCE(m.error_code, '') NOT IN ('CAMPAIGN_CANCELLED', ${MARKETING_STOPPED_CODE})
               WHEN 'NOT_READ' THEN m.status IN ('SENT', 'DELIVERED')
               ELSE m.sent_at IS NOT NULL AND m.status <> 'FAILED' AND NOT EXISTS (
                      SELECT 1 FROM whatsapp_messages i
                       WHERE i.direction = 'INBOUND' AND i.phone_e164 = m.phone_e164
                         AND i.created_at >= m.sent_at AND i.created_at < m.sent_at + ${REPLY_WINDOW}::interval)
             END`;
  }

  parentExists(parentId: string): Promise<{ id: string; whatsappCampaignsPausedAt: Date | null } | null> {
    return this.db.parent.findUnique({ where: { id: parentId }, select: { id: true, whatsappCampaignsPausedAt: true } });
  }

  async setCampaignsPaused(parentId: string, pausedAt: Date | null, by: string | null): Promise<void> {
    await this.db.parent.update({ where: { id: parentId }, data: { whatsappCampaignsPausedAt: pausedAt, whatsappCampaignsPausedBy: by } });
  }

  async queueMessages(c: WhatsappCampaign, messages: CampaignMessage[], skipped: number, createdBy: string, at: Date): Promise<void> {
    if (messages.length > 0) {
      await this.db.whatsappMessage.createMany({
        data: messages.map((m) => ({
          direction: 'OUTBOUND' as const,
          ...(m.missing ? { status: 'FAILED' as const, failedAt: at, errorCode: MISSING_DATA, errorText: missingText(m.missing) } : { status: 'QUEUED' as const }),
          kind: 'TEMPLATE' as const,
          phoneE164: m.phoneE164,
          parentId: m.parentId,
          campaignId: c.id,
          templateName: c.templateName,
          templateLanguage: c.templateLanguage,
          params: m.params,
          mediaKey: c.mediaKey,
          mediaType: c.mediaType,
          mediaName: c.mediaName,
          // One message per parent (or per kid) per campaign, even if starting is retried.
          dedupeKey: `campaign:${c.id}:${m.parentId}${m.childId ? `:${m.childId}` : ''}`,
          createdBy,
          createdAt: at,
          nextAttemptAt: at,
        })),
        skipDuplicates: true,
      });
    }
    await this.db.whatsappCampaign.update({ where: { id: c.id }, data: { recipientCount: messages.length, skippedCount: skipped } });
  }

  async cancel(id: string, by: string, at: Date): Promise<boolean> {
    const r = await this.db.whatsappCampaign.updateMany({ where: { id, status: { in: ['SCHEDULED', 'STARTED', 'PAUSED'] } }, data: { status: 'CANCELLED', cancelledAt: at, cancelledBy: by } });
    return r.count === 1;
  }

  async failQueued(campaignId: string, at: Date): Promise<number> {
    const r = await this.db.whatsappMessage.updateMany({
      where: { campaignId, status: 'QUEUED' },
      data: { status: 'FAILED', failedAt: at, errorCode: 'CAMPAIGN_CANCELLED', errorText: 'The campaign was cancelled before this message was sent.' },
    });
    return r.count;
  }
}
