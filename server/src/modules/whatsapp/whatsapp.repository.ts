import { Prisma, type WhatsappConnection, type WhatsappMessage } from '@prisma/client';
import type { DbClient } from '../../lib/prisma.js';
import { isUniqueViolation } from '../../lib/prisma.js';

export type { WhatsappConnection, WhatsappMessage };

export type ConnectionChange = Partial<
  Pick<
    WhatsappConnection,
    'phoneNumberId' | 'wabaId' | 'accessTokenEnc' | 'appSecretEnc' | 'verifyToken' | 'displayPhone' | 'verifiedName' | 'qualityRating' | 'status' | 'lastCheckedAt' | 'lastError' | 'updatedBy'
  >
>;

export interface NewOutbound {
  phoneE164: string;
  parentId: string | null;
  kind: 'TEMPLATE' | 'TEXT';
  templateName?: string;
  templateLanguage?: string;
  params?: string[];
  body?: string;
  media?: { key: string; type: string; name: string };
  dedupeKey?: string;
  createdBy: string | null;
  /** The app clock's now: the row is due from then (not the database's clock, which may differ). */
  at: Date;
}

export interface NewInbound {
  phoneE164: string;
  parentId: string | null;
  body: string;
  waMessageId: string;
  /** The name the person set on their own WhatsApp. */
  profileName: string | null;
  receivedAt: Date;
}

export type DeliveryStatus = 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';

export interface MessageFilter {
  direction?: 'OUTBOUND' | 'INBOUND';
  status?: WhatsappMessage['status'];
  parentId?: string;
  phoneE164?: string;
  /** Rows created before this message (keyset paging, newest first). */
  before?: { createdAt: Date; id: string };
  limit: number;
}

export interface ConsentNow {
  id: string;
  isCampaign: boolean;
  /** Null when the template is no longer in our list. */
  category: string | null;
  /** All false when the parent no longer exists. */
  whatsappOptIn: boolean;
  whatsappMarketingOptIn: boolean;
  campaignsPaused: boolean;
}

/** One conversation in the Inbox: a number that has written to us. */
export interface ChatRow {
  /** The id of the number's first message to us: it never changes, and keeps phone numbers out of URLs. */
  id: string;
  phoneE164: string;
  parentName: string | null;
  leadName: string | null;
  /** The name the Admin gave this number in the Inbox. */
  contactName: string | null;
  /** From their latest message that carried one. */
  profileName: string | null;
  kidNames: string[];
  /** Null while they have never written to us. */
  lastInboundAt: Date | null;
  /** Their messages since the chat was last opened or answered by us. */
  unread: number;
  /** They agreed to offers, as a parent or on their enquiry. */
  marketingOptIn: boolean;
  lastAt: Date;
  lastDirection: 'OUTBOUND' | 'INBOUND';
  lastStatus: WhatsappMessage['status'];
  lastBody: string | null;
  lastMediaType: string | null;
  lastTemplateName: string | null;
}

export interface WhatsappRepository {
  connection(): Promise<WhatsappConnection | null>;
  saveConnection(change: ConnectionChange & { verifyToken: string }): Promise<WhatsappConnection>;
  /** Adds an outbound message to the queue. With a dedupeKey already used, returns that message instead. */
  enqueue(message: NewOutbound): Promise<{ message: WhatsappMessage; created: boolean }>;
  /** Takes up to `limit` due messages for sending (QUEUED → SENDING), skipping rows another worker holds. */
  claimDue(now: Date, limit: number): Promise<WhatsappMessage[]>;
  /**
   * For the campaign and automation messages among `ids`: the template's category and the parent as they are now.
   * Test messages an Admin typed a number for are left out.
   */
  consentNow(ids: string[]): Promise<Map<string, ConsentNow>>;
  markSent(id: string, waMessageId: string, at: Date): Promise<void>;
  markRetry(id: string, nextAttemptAt: Date, code: string, text: string): Promise<void>;
  markFailed(id: string, code: string, text: string, at: Date): Promise<void>;
  /** Messages left in SENDING by a crash: we cannot know if Meta got them, so they fail rather than risk a double send. */
  failStuckSending(olderThan: Date, at: Date): Promise<number>;
  /** A delivery receipt from the webhook. Moves forward only (sent → delivered → read); returns false if unknown. */
  applyStatus(waMessageId: string, status: DeliveryStatus, at: Date, error?: { code: string; text: string }): Promise<boolean>;
  /** Stores a parent's message once (Meta may deliver a webhook twice). */
  saveInbound(message: NewInbound): Promise<boolean>;
  parentIdByPhone(phoneE164: string): Promise<string | null>;
  findById(id: string): Promise<WhatsappMessage | null>;
  list(filter: MessageFilter): Promise<WhatsappMessage[]>;
  /** The numbers that have written to us, latest message first. With `id`, only that conversation. */
  chats(limit: number, id?: string): Promise<ChatRow[]>;
  markRead(phoneE164: string, at: Date): Promise<void>;
  /** Our own name for a number; null removes it. */
  nameContact(phoneE164: string, name: string | null, updatedBy: string): Promise<void>;
}

const RANK: Record<string, number> = { QUEUED: 0, SENDING: 0, SENT: 1, DELIVERED: 2, READ: 3 };

export class PrismaWhatsappRepository implements WhatsappRepository {
  constructor(private readonly db: DbClient) {}

  connection(): Promise<WhatsappConnection | null> {
    return this.db.whatsappConnection.findUnique({ where: { id: 1 } });
  }

  saveConnection(change: ConnectionChange & { verifyToken: string }): Promise<WhatsappConnection> {
    const { verifyToken, ...rest } = change;
    return this.db.whatsappConnection.upsert({ where: { id: 1 }, create: { id: 1, verifyToken, ...rest }, update: rest });
  }

  async enqueue(m: NewOutbound): Promise<{ message: WhatsappMessage; created: boolean }> {
    try {
      const message = await this.db.whatsappMessage.create({
        data: {
          direction: 'OUTBOUND',
          status: 'QUEUED',
          phoneE164: m.phoneE164,
          parentId: m.parentId,
          kind: m.kind,
          templateName: m.templateName ?? null,
          templateLanguage: m.templateLanguage ?? null,
          params: m.params ? (m.params as Prisma.InputJsonValue) : Prisma.JsonNull,
          body: m.body ?? null,
          mediaKey: m.media?.key ?? null,
          mediaType: m.media?.type ?? null,
          mediaName: m.media?.name ?? null,
          dedupeKey: m.dedupeKey ?? null,
          createdBy: m.createdBy,
          createdAt: m.at,
          nextAttemptAt: m.at,
        },
      });
      return { message, created: true };
    } catch (error) {
      if (m.dedupeKey && isUniqueViolation(error)) {
        const existing = await this.db.whatsappMessage.findUnique({ where: { dedupeKey: m.dedupeKey } });
        if (existing) return { message: existing, created: false };
      }
      throw error;
    }
  }

  claimDue(now: Date, limit: number): Promise<WhatsappMessage[]> {
    return this.db.$queryRaw<WhatsappMessage[]>`
      UPDATE whatsapp_messages AS m
         SET status = 'SENDING', attempts = m.attempts + 1, next_attempt_at = ${now}
       WHERE m.id IN (
             SELECT id FROM whatsapp_messages
              WHERE direction = 'OUTBOUND' AND status = 'QUEUED' AND next_attempt_at <= ${now}
              ORDER BY next_attempt_at, id
              LIMIT ${limit}
                FOR UPDATE SKIP LOCKED)
      RETURNING m.id, m.phone_e164 AS "phoneE164", m.parent_id AS "parentId", m.kind, m.template_name AS "templateName",
                m.template_language AS "templateLanguage", m.params, m.body, m.media_key AS "mediaKey", m.media_type AS "mediaType", m.media_name AS "mediaName", m.attempts, m.created_at AS "createdAt",
                m.automation::text AS automation, m.dedupe_key AS "dedupeKey"`;
  }

  async consentNow(ids: string[]): Promise<Map<string, ConsentNow>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db.$queryRaw<ConsentNow[]>`
      SELECT m.id, (m.campaign_id IS NOT NULL) AS "isCampaign", t.category,
             COALESCE(p.whatsapp_opt_in, l.whatsapp_consent_at IS NOT NULL, false) AS "whatsappOptIn",
             COALESCE(p.whatsapp_marketing_opt_in, l.whatsapp_marketing_consent_at IS NOT NULL, false) AS "whatsappMarketingOptIn",
             (p.whatsapp_campaigns_paused_at IS NOT NULL) AS "campaignsPaused"
        FROM whatsapp_messages m
        LEFT JOIN parents p ON p.id = m.parent_id
        LEFT JOIN leads l ON l.id = m.lead_id
        LEFT JOIN whatsapp_templates t ON t.name = m.template_name AND t.language = m.template_language
       WHERE m.id = ANY(${ids}::uuid[]) AND (m.campaign_id IS NOT NULL OR m.automation IS NOT NULL)`;
    return new Map(rows.map((r) => [r.id, r]));
  }

  async markSent(id: string, waMessageId: string, at: Date): Promise<void> {
    await this.db.whatsappMessage.update({ where: { id }, data: { status: 'SENT', waMessageId, sentAt: at, errorCode: null, errorText: null } });
  }

  async markRetry(id: string, nextAttemptAt: Date, code: string, text: string): Promise<void> {
    await this.db.whatsappMessage.update({ where: { id }, data: { status: 'QUEUED', nextAttemptAt, errorCode: code, errorText: text } });
  }

  async markFailed(id: string, code: string, text: string, at: Date): Promise<void> {
    await this.db.whatsappMessage.update({ where: { id }, data: { status: 'FAILED', failedAt: at, errorCode: code, errorText: text } });
  }

  async failStuckSending(olderThan: Date, at: Date): Promise<number> {
    const r = await this.db.whatsappMessage.updateMany({
      where: { direction: 'OUTBOUND', status: 'SENDING', nextAttemptAt: { lt: olderThan } },
      data: { status: 'FAILED', failedAt: at, errorCode: 'SEND_INTERRUPTED', errorText: 'Sending stopped half way (the server restarted). Not sent again, to avoid a double message.' },
    });
    return r.count;
  }

  async applyStatus(waMessageId: string, status: DeliveryStatus, at: Date, error?: { code: string; text: string }): Promise<boolean> {
    const current = await this.db.whatsappMessage.findUnique({ where: { waMessageId }, select: { id: true, status: true } });
    if (!current) return false;
    if (status === 'FAILED') {
      if (current.status === 'READ' || current.status === 'FAILED') return true;
      await this.db.whatsappMessage.update({ where: { id: current.id }, data: { status: 'FAILED', failedAt: at, errorCode: error?.code ?? null, errorText: error?.text ?? null } });
      return true;
    }
    if (current.status === 'FAILED' || (RANK[current.status] ?? 0) >= RANK[status]!) return true;
    const stamp = status === 'SENT' ? { sentAt: at } : status === 'DELIVERED' ? { deliveredAt: at } : { readAt: at };
    await this.db.whatsappMessage.update({ where: { id: current.id }, data: { status, ...stamp } });
    return true;
  }

  async saveInbound(m: NewInbound): Promise<boolean> {
    try {
      await this.db.whatsappMessage.create({
        data: {
          direction: 'INBOUND',
          status: 'RECEIVED',
          kind: 'TEXT',
          phoneE164: m.phoneE164,
          parentId: m.parentId,
          body: m.body,
          waMessageId: m.waMessageId,
          profileName: m.profileName,
          createdAt: m.receivedAt,
          params: Prisma.JsonNull,
        },
      });
      return true;
    } catch (error) {
      if (isUniqueViolation(error)) return false;
      throw error;
    }
  }

  async nameContact(phoneE164: string, name: string | null, updatedBy: string): Promise<void> {
    if (name) await this.db.whatsappContact.upsert({ where: { phoneE164 }, create: { phoneE164, name, updatedBy }, update: { name, updatedBy } });
    else await this.db.whatsappContact.deleteMany({ where: { phoneE164 } });
  }

  async markRead(phoneE164: string, at: Date): Promise<void> {
    await this.db.whatsappChatRead.upsert({ where: { phoneE164 }, create: { phoneE164, readAt: at }, update: { readAt: at } });
  }

  async parentIdByPhone(phoneE164: string): Promise<string | null> {
    const p = await this.db.parent.findUnique({ where: { phoneE164 }, select: { id: true } });
    return p?.id ?? null;
  }

  findById(id: string): Promise<WhatsappMessage | null> {
    return this.db.whatsappMessage.findUnique({ where: { id } });
  }

  list(f: MessageFilter): Promise<WhatsappMessage[]> {
    return this.db.whatsappMessage.findMany({
      where: {
        ...(f.direction ? { direction: f.direction } : {}),
        ...(f.status ? { status: f.status } : {}),
        ...(f.parentId ? { parentId: f.parentId } : {}),
        ...(f.phoneE164 ? { phoneE164: f.phoneE164 } : {}),
        ...(f.before
          ? { OR: [{ createdAt: { lt: f.before.createdAt } }, { createdAt: f.before.createdAt, id: { lt: f.before.id } }] }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: f.limit,
    });
  }

  chats(limit: number, id?: string): Promise<ChatRow[]> {
    const only = id ? Prisma.sql`WHERE f.id = ${id}::uuid` : Prisma.empty;
    return this.db.$queryRaw<ChatRow[]>`
      WITH first_message AS (
        SELECT DISTINCT ON (phone_e164) phone_e164, id
          FROM whatsapp_messages
         ORDER BY phone_e164, created_at, id
      )
      SELECT f.id, f.phone_e164 AS "phoneE164", p.full_name AS "parentName", l.parent_name AS "leadName",
             (SELECT k.name FROM whatsapp_contacts k WHERE k.phone_e164 = f.phone_e164) AS "contactName",
             (SELECT n.profile_name FROM whatsapp_messages n WHERE n.phone_e164 = f.phone_e164 AND n.profile_name IS NOT NULL ORDER BY n.created_at DESC, n.id DESC LIMIT 1) AS "profileName",
             CASE WHEN p.id IS NOT NULL
                  THEN ARRAY(SELECT c.first_name FROM guardianships g JOIN children c ON c.id = g.child_id WHERE g.parent_id = p.id ORDER BY c.first_name)
                  ELSE array_remove(ARRAY[l.child_name], NULL) END AS "kidNames",
             (SELECT max(i.created_at) FROM whatsapp_messages i WHERE i.phone_e164 = f.phone_e164 AND i.direction = 'INBOUND') AS "lastInboundAt",
             (SELECT count(*)::int FROM whatsapp_messages u WHERE u.phone_e164 = f.phone_e164 AND u.direction = 'INBOUND'
                 AND u.created_at > GREATEST(
                   COALESCE((SELECT r.read_at FROM whatsapp_chat_reads r WHERE r.phone_e164 = f.phone_e164), '-infinity'),
                   COALESCE((SELECT max(o.created_at) FROM whatsapp_messages o WHERE o.phone_e164 = f.phone_e164 AND o.direction = 'OUTBOUND' AND o.automation IS NULL AND o.campaign_id IS NULL), '-infinity'))) AS unread,
             COALESCE(p.whatsapp_marketing_opt_in, l.whatsapp_marketing_consent_at IS NOT NULL, false) AS "marketingOptIn",
             last.created_at AS "lastAt", last.direction AS "lastDirection", last.status AS "lastStatus", last.body AS "lastBody", last.media_type AS "lastMediaType", last.template_name AS "lastTemplateName"
        FROM first_message f
        JOIN LATERAL (SELECT created_at, direction, status, body, media_type, template_name FROM whatsapp_messages m
                       WHERE m.phone_e164 = f.phone_e164 ORDER BY m.created_at DESC, m.id DESC LIMIT 1) last ON true
        LEFT JOIN parents p ON p.phone_e164 = f.phone_e164
        LEFT JOIN LATERAL (SELECT parent_name, child_name, whatsapp_marketing_consent_at FROM leads WHERE phone_e164 = f.phone_e164 ORDER BY created_at DESC LIMIT 1) l ON p.id IS NULL
       ${only}
       ORDER BY last.created_at DESC, f.id
       LIMIT ${limit}`;
  }
}
