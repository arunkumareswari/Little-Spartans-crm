import { randomBytes, randomUUID } from 'node:crypto';
import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, NotFoundError, UnauthenticatedError } from '../../core/errors.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import type { WhatsappCloudApi, WhatsappCredentials } from '../../integrations/whatsapp-cloud.js';
import { DOCUMENT_HEADER_REASON, WhatsappApiError, verifyMetaSignature } from '../../integrations/whatsapp-cloud.js';
import type { FileStore } from '../../integrations/file-store.js';
import type { FieldCipher } from '../../lib/field-crypto.js';
import { normaliseIndianMobile } from '../../lib/phone.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { PaymentRepository } from '../payments/payment.repository.js';
import { receiptDocument } from './receipt-document.js';
import { hasConsent, isMarketing } from './whatsapp-consent.js';
import { mediaKind, mediaName, parseMedia, type MediaKind } from './whatsapp-media.js';
import { cleanValue, MISSING_DATA } from './whatsapp-variables.js';
import type { WhatsappCampaignRepository } from './whatsapp-campaign.repository.js';
import type { ChatRow, ConsentNow, DeliveryStatus, WhatsappConnection, WhatsappMessage, WhatsappRepository } from './whatsapp.repository.js';

type Repos = { whatsapp: WhatsappRepository; whatsappCampaigns: WhatsappCampaignRepository; audit: AuditRepository; payments: PaymentRepository };

/** Tries per message before it is marked failed; the wait doubles each time from 30 seconds. */
export const MAX_ATTEMPTS = 5;
const FIRST_RETRY_MS = 30_000;
/** A message still SENDING after this long was cut off by a restart. */
const STUCK_AFTER_MS = 10 * 60_000;
/** A template message still waiting after this long is old news (WhatsApp was down or disconnected): it is not sent. */
export const EXPIRE_AFTER_MS = 24 * 60 * 60_000;

/** WhatsApp lets us answer in our own words only for this long after the person's last message. */
export const REPLY_WINDOW_MS = 24 * 60 * 60_000;

export interface ChatView extends ChatRow {
  /** Until when we can answer in our own words; past = the window is closed. */
  replyUntil: Date;
}

export interface ConnectionView {
  status: WhatsappConnection['status'];
  phoneNumberId: string | null;
  wabaId: string | null;
  hasAccessToken: boolean;
  hasAppSecret: boolean;
  displayPhone: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  lastCheckedAt: Date | null;
  lastError: string | null;
  /** What the Admin pastes into Meta's webhook settings. */
  webhookUrl: string;
  verifyToken: string;
}

export interface TemplateInput {
  templateName: string;
  language: string;
  params: string[];
}

export interface ConnectInput {
  phoneNumberId: string;
  wabaId: string;
  /** Left out to keep the saved one. */
  accessToken?: string | undefined;
  appSecret?: string | undefined;
}

export interface MessageView {
  id: string;
  direction: WhatsappMessage['direction'];
  phoneE164: string;
  parentId: string | null;
  kind: WhatsappMessage['kind'];
  templateName: string | null;
  params: string[] | null;
  body: string | null;
  /** Set for a photo, video or PDF we sent; the file is at /messages/:id/media. */
  mediaType: string | null;
  mediaName: string | null;
  status: WhatsappMessage['status'];
  errorCode: string | null;
  errorText: string | null;
  attempts: number;
  createdAt: Date;
  sentAt: Date | null;
  deliveredAt: Date | null;
  readAt: Date | null;
  failedAt: Date | null;
}

export function toMessageView(m: WhatsappMessage): MessageView {
  return {
    id: m.id,
    direction: m.direction,
    phoneE164: m.phoneE164,
    parentId: m.parentId,
    kind: m.kind,
    templateName: m.templateName,
    params: Array.isArray(m.params) ? (m.params as string[]) : null,
    body: m.body,
    mediaType: m.mediaType,
    mediaName: m.mediaName,
    status: m.status,
    errorCode: m.errorCode,
    errorText: m.errorText,
    attempts: m.attempts,
    createdAt: m.createdAt,
    sentAt: m.sentAt,
    deliveredAt: m.deliveredAt,
    readAt: m.readAt,
    failedAt: m.failedAt,
  };
}

// Someone who never wrote has no reply window: it shows as closed, and only a template can go.
const chatView = (r: ChatRow): ChatView => ({ ...r, replyUntil: new Date(r.lastInboundAt ? r.lastInboundAt.getTime() + REPLY_WINDOW_MS : 0) });

/** "+91 98400 12345", "9840012345" or "+447700900123" → E.164, or null. */
export function toE164(input: string): string | null {
  const indian = normaliseIndianMobile(input);
  if (indian) return indian;
  const compact = input.replace(/[\s()-]/g, '');
  return /^\+[1-9]\d{7,14}$/.test(compact) ? compact : null;
}

/** Why a queued message must not go: the parent's answer changed since it was queued, or a value is blank. */
function sendBlock(c: ConsentNow | undefined, params: unknown): { code: string; text: string } | null {
  if (!c) return null; // a test message
  if (!hasConsent(c, c.category)) return { code: 'NO_CONSENT', text: `Not sent: the parent has not agreed to WhatsApp ${isMarketing(c.category) ? 'offers' : 'updates'}.` };
  if (c.isCampaign && c.campaignsPaused) return { code: 'CAMPAIGNS_PAUSED', text: 'Not sent: campaigns are paused for this parent.' };
  if (Array.isArray(params) && params.some((p) => !cleanValue(String(p ?? '')))) return { code: MISSING_DATA, text: 'Not sent: a value in the message is empty.' };
  return null;
}

/** Meta's webhook body, only the parts we read. */
interface WebhookBody {
  object?: string;
  entry?: Array<{
    changes?: Array<{
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string };
        statuses?: Array<{ id?: string; status?: string; timestamp?: string; errors?: Array<{ code?: number; title?: string; message?: string }> }>;
        contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
        messages?: Array<{ id?: string; from?: string; timestamp?: string; type?: string; text?: { body?: string }; button?: { text?: string }; interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } } }>;
      };
    }>;
  }>;
}

const DELIVERY: Record<string, DeliveryStatus> = { sent: 'SENT', delivered: 'DELIVERED', read: 'READ', failed: 'FAILED' };

function unixToDate(ts: string | undefined, fallback: Date): Date {
  const n = Number(ts);
  return Number.isFinite(n) && n > 0 ? new Date(n * 1000) : fallback;
}

/** What a parent's message says, in one line. Media and other kinds are named, not downloaded (yet). */
function inboundText(m: NonNullable<NonNullable<NonNullable<NonNullable<WebhookBody['entry']>[number]['changes']>[number]['value']>['messages']>[number]): string {
  if (m.type === 'text' && m.text?.body) return m.text.body;
  if (m.type === 'button' && m.button?.text) return m.button.text;
  if (m.type === 'interactive') return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? '[reply]';
  return `[${m.type ?? 'message'}]`;
}

/**
 * WhatsApp (Module 7, phase 1): the academy's number, a test message, the send queue and the webhook.
 * Permission checks are on the routes. Secrets never leave this class unencrypted except to call Meta.
 */
export class WhatsappService {
  constructor(
    private readonly uow: UnitOfWork<Repos>,
    /** Public for the template and campaign service, which calls Meta with the same account. */
    readonly api: WhatsappCloudApi,
    private readonly cipher: FieldCipher,
    private readonly clock: Clock,
    private readonly apiBaseUrl: string,
    private readonly files: FileStore,
  ) {}

  private webhookUrl(): string {
    return `${this.apiBaseUrl}/api/v1/webhooks/whatsapp`;
  }

  /** The connection row, created on first use with a fresh verify token. */
  private async row(): Promise<WhatsappConnection> {
    const existing = await this.uow.repos.whatsapp.connection();
    if (existing) return existing;
    return this.uow.repos.whatsapp.saveConnection({ verifyToken: randomBytes(24).toString('base64url') });
  }

  private view(c: WhatsappConnection): ConnectionView {
    return {
      status: c.status,
      phoneNumberId: c.phoneNumberId,
      wabaId: c.wabaId,
      hasAccessToken: !!c.accessTokenEnc,
      hasAppSecret: !!c.appSecretEnc,
      displayPhone: c.displayPhone,
      verifiedName: c.verifiedName,
      qualityRating: c.qualityRating,
      lastCheckedAt: c.lastCheckedAt,
      lastError: c.lastError,
      webhookUrl: this.webhookUrl(),
      verifyToken: c.verifyToken,
    };
  }

  private credentials(c: WhatsappConnection): WhatsappCredentials | null {
    if (!c.phoneNumberId || !c.accessTokenEnc) return null;
    return { phoneNumberId: c.phoneNumberId, accessToken: this.cipher.decrypt(c.accessTokenEnc) };
  }

  /** The saved credentials and WABA id when connected, else null. For the template and campaign services. */
  async activeAccount(): Promise<{ creds: WhatsappCredentials; wabaId: string } | null> {
    const c = await this.uow.repos.whatsapp.connection();
    const creds = c && c.status === 'CONNECTED' ? this.credentials(c) : null;
    return creds && c?.wabaId ? { creds, wabaId: c.wabaId } : null;
  }

  async connection(): Promise<ConnectionView> {
    return this.view(await this.row());
  }

  /** Saves the number and secrets, then asks Meta about the number: CONNECTED if it answers, ERROR if not. */
  async connect(actor: ActorContext, input: ConnectInput): Promise<ConnectionView> {
    const before = await this.row();
    if (!input.accessToken && !before.accessTokenEnc) throw new BusinessRuleError('ACCESS_TOKEN_REQUIRED', 'Paste the access token from Meta to connect.');
    if (!input.appSecret && !before.appSecretEnc) throw new BusinessRuleError('APP_SECRET_REQUIRED', 'Paste the app secret from Meta, so we can check that messages really come from WhatsApp.');
    await this.uow.repos.whatsapp.saveConnection({
      verifyToken: before.verifyToken,
      phoneNumberId: input.phoneNumberId,
      wabaId: input.wabaId,
      ...(input.accessToken ? { accessTokenEnc: new Uint8Array(this.cipher.encrypt(input.accessToken)) } : {}),
      ...(input.appSecret ? { appSecretEnc: new Uint8Array(this.cipher.encrypt(input.appSecret)) } : {}),
      updatedBy: actor.userId,
    });
    const after = await this.check();
    await this.uow.repos.audit.append(
      auditFrom(actor, {
        action: 'whatsapp.connect',
        entityType: 'whatsapp_connection',
        entityId: '1',
        // Never the token or secret: only that they changed.
        after: { phoneNumberId: input.phoneNumberId, wabaId: input.wabaId, accessTokenChanged: !!input.accessToken, appSecretChanged: !!input.appSecret, status: after.status },
      }),
    );
    return after;
  }

  /** Asks Meta about the saved number and records the answer. */
  async check(): Promise<ConnectionView> {
    const c = await this.row();
    const creds = this.credentials(c);
    const now = this.clock.now();
    if (!creds) return this.view(await this.uow.repos.whatsapp.saveConnection({ verifyToken: c.verifyToken, status: 'NOT_CONNECTED', lastCheckedAt: now, lastError: null }));
    try {
      const info = await this.api.numberInfo(creds);
      return this.view(await this.uow.repos.whatsapp.saveConnection({ verifyToken: c.verifyToken, ...info, status: 'CONNECTED', lastCheckedAt: now, lastError: null }));
    } catch (error) {
      const text = error instanceof WhatsappApiError ? error.message : 'Could not check the number with WhatsApp.';
      return this.view(await this.uow.repos.whatsapp.saveConnection({ verifyToken: c.verifyToken, status: 'ERROR', lastCheckedAt: now, lastError: text }));
    }
  }

  /** Forgets the number and its secrets. Queued messages stay queued and go once connected again. */
  async disconnect(actor: ActorContext, reason: string): Promise<ConnectionView> {
    const c = await this.row();
    const after = await this.uow.repos.whatsapp.saveConnection({
      verifyToken: randomBytes(24).toString('base64url'),
      phoneNumberId: null,
      wabaId: null,
      accessTokenEnc: null,
      appSecretEnc: null,
      displayPhone: null,
      verifiedName: null,
      qualityRating: null,
      status: 'NOT_CONNECTED',
      lastError: null,
      updatedBy: actor.userId,
    });
    await this.uow.repos.audit.append(auditFrom(actor, { action: 'whatsapp.disconnect', entityType: 'whatsapp_connection', entityId: '1', before: { phoneNumberId: c.phoneNumberId, status: c.status }, reason }));
    return this.view(after);
  }

  /** Sends one approved template now, to check the set-up end to end. */
  async sendTest(actor: ActorContext, input: TemplateInput & { to: string }): Promise<MessageView> {
    const phone = toE164(input.to);
    if (!phone) throw new BusinessRuleError('PHONE_INVALID', 'Enter a mobile number like +91 98400 12345.');
    return this.sendTemplateNow(actor, 'whatsapp.test_send', phone, input);
  }

  private async mustBeConnected(): Promise<void> {
    if ((await this.row()).status !== 'CONNECTED') throw new BusinessRuleError('WHATSAPP_NOT_CONNECTED', 'Connect WhatsApp first.');
  }

  private async sendTemplateNow(actor: ActorContext, action: string, phone: string, input: TemplateInput): Promise<MessageView> {
    await this.mustBeConnected();
    // A template we know is checked before Meta sees it; others (like hello_world) are Meta's to judge.
    const t = await this.uow.repos.whatsappCampaigns.findTemplate(input.templateName, input.language);
    if (t) {
      if (t.status !== 'APPROVED') throw new BusinessRuleError('TEMPLATE_NOT_APPROVED', 'Only a template Meta has approved can be sent.');
      if (t.unsupportedReason) throw new BusinessRuleError('TEMPLATE_UNSUPPORTED', t.unsupportedReason);
      if (input.params.length !== t.paramCount || input.params.some((p) => !cleanValue(p))) {
        throw new BusinessRuleError('TEMPLATE_PARAMS', `Fill in all ${t.paramCount} value${t.paramCount === 1 ? '' : 's'} of this template.`);
      }
    }
    const { message } = await this.uow.repos.whatsapp.enqueue({
      phoneE164: phone,
      parentId: await this.uow.repos.whatsapp.parentIdByPhone(phone),
      kind: 'TEMPLATE',
      templateName: input.templateName,
      templateLanguage: input.language,
      params: input.params,
      createdBy: actor.userId,
      at: this.clock.now(),
    });
    await this.uow.repos.audit.append(auditFrom(actor, { action, entityType: 'whatsapp_message', entityId: message.id, after: { templateName: input.templateName } }));
    await this.processQueue(10);
    const sent = await this.uow.repos.whatsapp.findById(message.id);
    return toMessageView(sent ?? message);
  }

  /**
   * One pass of the sender: fails messages cut off by a restart, then sends what is due.
   * Safe to run from several processes at once (rows are claimed with SKIP LOCKED). Returns how many were tried.
   */
  async processQueue(limit = 20): Promise<number> {
    const repo = this.uow.repos.whatsapp;
    const now = this.clock.now();
    await repo.failStuckSending(new Date(now.getTime() - STUCK_AFTER_MS), now);
    const c = await repo.connection();
    const creds = c && c.status === 'CONNECTED' ? this.credentials(c) : null;
    if (!creds) return 0; // not connected: messages wait in the queue
    const due = await repo.claimDue(now, limit);
    const consent = await repo.consentNow(due.map((m) => m.id));
    for (const m of due) {
      const block =
        m.kind === 'TEMPLATE' && now.getTime() - m.createdAt.getTime() > EXPIRE_AFTER_MS
          ? { code: 'EXPIRED', text: 'Not sent: it waited more than 24 hours.' }
          : sendBlock(consent.get(m.id), m.params);
      if (block) {
        await repo.markFailed(m.id, block.code, block.text, this.clock.now());
        continue;
      }
      try {
        const { waMessageId } =
          m.kind === 'TEMPLATE'
            ? await this.api.sendTemplate(creds, { to: m.phoneE164, name: m.templateName!, language: m.templateLanguage ?? 'en', bodyParams: Array.isArray(m.params) ? (m.params as string[]) : [], ...(m.mediaKey ? { header: await this.headerFor(creds, m) } : { document: await this.documentFor(m) }) })
            : m.mediaKey
              ? await this.sendFile(creds, m)
              : await this.api.sendText(creds, m.phoneE164, m.body ?? '');
        await repo.markSent(m.id, waMessageId, this.clock.now());
      } catch (error) {
        const e = error instanceof WhatsappApiError ? error : new WhatsappApiError('UNKNOWN', 'Sending failed for an unknown reason.', true);
        if (e.retryable && m.attempts < MAX_ATTEMPTS) {
          await repo.markRetry(m.id, new Date(this.clock.now().getTime() + FIRST_RETRY_MS * 2 ** (m.attempts - 1)), e.code, e.message);
        } else {
          await repo.markFailed(m.id, e.code, e.message, this.clock.now());
        }
      }
    }
    return due.length;
  }

  /** The receipt PDF, when the Payment receipt automation uses a template with a file header. */
  private async documentFor(m: WhatsappMessage): Promise<{ data: Buffer; fileName: string } | undefined> {
    if (m.automation !== 'PAYMENT_RECEIPT') return undefined;
    const template = await this.uow.repos.whatsappCampaigns.findTemplate(m.templateName!, m.templateLanguage ?? 'en');
    if (template?.unsupportedReason !== DOCUMENT_HEADER_REASON) return undefined;
    // The automation's key is auto:PAYMENT_RECEIPT:<payment id>:<parent id>.
    const payment = await this.uow.repos.payments.findById(m.dedupeKey?.split(':')[2] ?? '');
    if (!payment || payment.status !== 'PAID') throw new WhatsappApiError('NO_RECEIPT', 'Not sent: this payment was voided or removed.', false);
    return receiptDocument(payment);
  }

  /** Campaign file → WhatsApp media id, so it is uploaded once and not once per parent. */
  private readonly headerIds = new Map<string, string>();

  private async headerFor(creds: WhatsappCredentials, m: WhatsappMessage): Promise<{ kind: MediaKind; mediaId: string; fileName: string }> {
    const key = `${creds.phoneNumberId}:${m.mediaKey}`;
    let mediaId = this.headerIds.get(key);
    if (!mediaId) {
      const data = await this.files.read(m.mediaKey!);
      if (!data) throw new WhatsappApiError('FILE_MISSING', 'The file is no longer on the server.', false);
      mediaId = await this.api.uploadMedia(creds, data, m.mediaType!, m.mediaName!);
      this.headerIds.set(key, mediaId);
    }
    return { kind: mediaKind(m.mediaType!), mediaId, fileName: m.mediaName! };
  }

  readFile(key: string): Promise<Buffer | null> {
    return this.files.read(key);
  }

  /** Keeps a campaign's or template's file on the server; it must be the kind the template's header takes. */
  async saveCampaignFile(file: { name: string; data: string }, kind: MediaKind): Promise<{ key: string; type: string; name: string }> {
    const parsed = parseMedia(file.data);
    if (mediaKind(parsed.contentType) !== kind) {
      throw new BusinessRuleError('MEDIA_TYPE', `This template needs ${kind === 'image' ? 'a JPG or PNG photo' : kind === 'video' ? 'an MP4 video' : 'a PDF'}.`);
    }
    const saved = { key: `whatsapp/campaign-${randomUUID()}.${parsed.ext}`, type: parsed.contentType, name: mediaName(file.name, parsed.ext) };
    await this.files.save(saved.key, parsed.data);
    return saved;
  }

  private async sendFile(creds: WhatsappCredentials, m: WhatsappMessage): Promise<{ waMessageId: string }> {
    const data = await this.files.read(m.mediaKey!);
    if (!data) throw new WhatsappApiError('FILE_MISSING', 'The file is no longer on the server.', false);
    return this.api.sendMedia(creds, { to: m.phoneE164, kind: mediaKind(m.mediaType!), data, contentType: m.mediaType!, fileName: m.mediaName!, caption: m.body ?? '' });
  }

  /** Meta's one-time GET when the webhook is set up: echo the challenge if the token matches. */
  async verifyWebhook(mode: string | undefined, token: string | undefined, challenge: string | undefined): Promise<string> {
    const c = await this.row();
    if (mode !== 'subscribe' || !token || !challenge || token !== c.verifyToken) throw new UnauthenticatedError('The verify token does not match.');
    return challenge;
  }

  /** A webhook POST: checked against the app secret, then delivery receipts and parents' messages are stored. */
  async receiveWebhook(rawBody: Buffer, signature: string | undefined): Promise<{ statuses: number; messages: number }> {
    const c = await this.row();
    if (!c.appSecretEnc || !verifyMetaSignature(rawBody, signature, this.cipher.decrypt(c.appSecretEnc))) {
      throw new UnauthenticatedError('The webhook signature does not match.');
    }
    let body: WebhookBody;
    try {
      body = JSON.parse(rawBody.toString('utf8')) as WebhookBody;
    } catch {
      throw new BusinessRuleError('WEBHOOK_BODY', 'The webhook body is not JSON.');
    }
    const repo = this.uow.repos.whatsapp;
    const now = this.clock.now();
    let statuses = 0;
    let messages = 0;
    for (const entry of body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        // Only our own number: a shared Meta app may also carry other numbers' traffic.
        if (!value || (c.phoneNumberId && value.metadata?.phone_number_id && value.metadata.phone_number_id !== c.phoneNumberId)) continue;
        for (const s of value.statuses ?? []) {
          const status = s.status ? DELIVERY[s.status] : undefined;
          if (!s.id || !status) continue;
          const err = s.errors?.[0];
          const ok = await repo.applyStatus(s.id, status, unixToDate(s.timestamp, now), err ? { code: String(err.code ?? 'FAILED'), text: err.message ?? err.title ?? 'WhatsApp could not deliver the message.' } : undefined);
          if (ok) statuses += 1;
        }
        for (const m of value.messages ?? []) {
          if (!m.id || !m.from) continue;
          const phone = `+${m.from.replace(/[^\d]/g, '')}`;
          const saved = await repo.saveInbound({ phoneE164: phone, parentId: await repo.parentIdByPhone(phone), body: inboundText(m).slice(0, 4096), waMessageId: m.id, profileName: cleanValue(value.contacts?.find((p) => p.wa_id === m.from)?.profile?.name).slice(0, 100) || null, receivedAt: unixToDate(m.timestamp, now) });
          if (saved) {
            messages += 1;
            // Not awaited: Meta is answered at once.
            void this.onInbound?.(phone, inboundText(m));
          }
        }
      }
    }
    return { statuses, messages };
  }

  async messages(filter: { direction?: 'OUTBOUND' | 'INBOUND'; status?: WhatsappMessage['status']; parentId?: string; cursor?: string; limit: number }): Promise<{ items: MessageView[]; nextCursor: string | null }> {
    let before: { createdAt: Date; id: string } | undefined;
    if (filter.cursor) {
      const anchor = await this.uow.repos.whatsapp.findById(filter.cursor);
      if (!anchor) throw new NotFoundError('Message', filter.cursor);
      before = { createdAt: anchor.createdAt, id: anchor.id };
    }
    const rows = await this.uow.repos.whatsapp.list({
      ...(filter.direction ? { direction: filter.direction } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.parentId ? { parentId: filter.parentId } : {}),
      ...(before ? { before } : {}),
      limit: filter.limit + 1,
    });
    const page = rows.slice(0, filter.limit);
    return { items: page.map(toMessageView), nextCursor: rows.length > filter.limit ? page[page.length - 1]!.id : null };
  }

  /** Told about each new message from a parent (notifications). */
  onInbound?: (phoneE164: string, body: string) => Promise<void>;

  /** The Inbox list: every number we have written to or heard from, latest first. */
  async chats(): Promise<ChatView[]> {
    return (await this.uow.repos.whatsapp.chats(200)).map(chatView);
  }

  private async chatRow(id: string): Promise<ChatRow> {
    const [row] = await this.uow.repos.whatsapp.chats(1, id);
    if (!row) throw new NotFoundError('Chat', id);
    return row;
  }

  /** The chat was opened: its count of new messages starts again. */
  async markRead(id: string): Promise<ChatView> {
    await this.uow.repos.whatsapp.markRead((await this.chatRow(id)).phoneE164, this.clock.now());
    return chatView(await this.chatRow(id));
  }

  /** The phone number of a chat. */
  async chatPhone(id: string): Promise<string> {
    return (await this.chatRow(id)).phoneE164;
  }

  /** Names a number that is not in Kids or Enquiries (theirs is changed there). Blank goes back to the person's own WhatsApp name. */
  async nameChat(actor: ActorContext, id: string, name: string): Promise<ChatView> {
    const row = await this.chatRow(id);
    if (row.parentName || row.leadName) throw new BusinessRuleError('CONTACT_KNOWN', 'This name comes from Kids or Enquiries. Change it there.');
    await this.uow.run(async (repos) => {
      await repos.whatsapp.nameContact(row.phoneE164, name || null, actor.userId);
      await repos.audit.append(auditFrom(actor, { action: 'whatsapp.contact_name', entityType: 'whatsapp_chat', entityId: id, before: { name: row.contactName }, after: { name: name || null } }));
    });
    return chatView(await this.chatRow(id));
  }

  /** One conversation, oldest first (the latest 100 messages). A template message carries the text the person saw. */
  async chat(id: string): Promise<{ chat: ChatView; messages: MessageView[] }> {
    const row = await this.chatRow(id);
    const rows = (await this.uow.repos.whatsapp.list({ phoneE164: row.phoneE164, limit: 100 })).reverse();
    const texts = new Map<string, string | null>();
    for (const m of rows) {
      const key = `${m.templateName}|${m.templateLanguage}`;
      if (m.kind !== 'TEMPLATE' || !m.templateName || texts.has(key)) continue;
      texts.set(key, (await this.uow.repos.whatsappCampaigns.findTemplate(m.templateName, m.templateLanguage ?? 'en'))?.body ?? null);
    }
    const messages = rows.map((m) => {
      const view = toMessageView(m);
      const text = m.kind === 'TEMPLATE' ? texts.get(`${m.templateName}|${m.templateLanguage}`) : null;
      return text ? { ...view, body: text.replace(/\{\{(\d+)\}\}/g, (all, n: string) => view.params?.[Number(n) - 1] ?? all) } : view;
    });
    return { chat: chatView(row), messages };
  }

  /** Sends an approved template to a person who has written to us; this also works after the 24 hours. */
  async replyTemplate(actor: ActorContext, id: string, input: TemplateInput): Promise<MessageView> {
    const chat = await this.chatRow(id);
    const t = await this.uow.repos.whatsappCampaigns.findTemplate(input.templateName, input.language);
    if (!t) throw new BusinessRuleError('TEMPLATE_UNKNOWN', 'This template is not in our list. Open Templates and press Sync from Meta.');
    if (isMarketing(t.category) && !chat.marketingOptIn) throw new BusinessRuleError('NO_CONSENT', 'This is an offer template, and this person has not agreed to receive offers.');
    return this.sendTemplateNow(actor, 'whatsapp.reply', chat.phoneE164, input);
  }

  /** The file of a message we sent. */
  async media(messageId: string): Promise<{ data: Buffer; contentType: string; name: string }> {
    const m = await this.uow.repos.whatsapp.findById(messageId);
    const data = m?.mediaKey ? await this.files.read(m.mediaKey) : null;
    if (!m || !data) throw new NotFoundError('File', messageId);
    return { data, contentType: m.mediaType!, name: m.mediaName! };
  }

  /** Answers a person in our own words, with a file if there is one, only within 24 hours of their last message (WhatsApp's rule). */
  async reply(actor: ActorContext, id: string, body: string, file?: { name: string; data: string }): Promise<MessageView> {
    await this.mustBeConnected();
    const chat = chatView(await this.chatRow(id));
    const now = this.clock.now();
    if (chat.replyUntil <= now) throw new BusinessRuleError('REPLY_WINDOW_CLOSED', 'It is more than 24 hours since their last message, so WhatsApp does not allow a reply. You can reply when they write again.');
    let media: { key: string; type: string; name: string } | undefined;
    if (file) {
      const parsed = parseMedia(file.data);
      media = { key: `whatsapp/${randomUUID()}.${parsed.ext}`, type: parsed.contentType, name: mediaName(file.name, parsed.ext) };
      await this.files.save(media.key, parsed.data);
    }
    const { message } = await this.uow.repos.whatsapp.enqueue({
      phoneE164: chat.phoneE164,
      parentId: await this.uow.repos.whatsapp.parentIdByPhone(chat.phoneE164),
      kind: 'TEXT',
      body,
      ...(media ? { media } : {}),
      createdBy: actor.userId,
      at: now,
    });
    await this.uow.repos.audit.append(auditFrom(actor, { action: 'whatsapp.reply', entityType: 'whatsapp_message', entityId: message.id }));
    // A file is slow to pass on to WhatsApp: the send queue does it within seconds, and the page is not kept waiting.
    if (media) return toMessageView(message);
    await this.processQueue(10);
    return toMessageView((await this.uow.repos.whatsapp.findById(message.id)) ?? message);
  }
}
