import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Port to Meta's WhatsApp Cloud API (Graph API). The service depends on this interface only, so tests use the
 * memory fake below and no request ever leaves the machine.
 */
export interface WhatsappCredentials {
  phoneNumberId: string;
  accessToken: string;
}

export interface WhatsappNumberInfo {
  displayPhone: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
}

export interface TemplateSend {
  /** E.164 with the plus, e.g. +919840012345. */
  to: string;
  name: string;
  language: string;
  /** Body variables in order: {{1}}, {{2}}, … */
  bodyParams: string[];
  /** The file of a document header. */
  document?: { data: Buffer; fileName: string };
  /** A header file already uploaded with `uploadMedia`, so one campaign file is not uploaded once per parent. */
  header?: { kind: HeaderKind; mediaId: string; fileName: string };
}

export type HeaderKind = 'image' | 'video' | 'document';

/** A message template as Meta lists it, reduced to what we use. */
export interface MetaTemplate {
  metaId: string;
  name: string;
  language: string;
  /** MARKETING, UTILITY or AUTHENTICATION. */
  category: string;
  /** Meta's own word: APPROVED, PENDING, REJECTED, PAUSED, DISABLED, IN_APPEAL, ... */
  status: string;
  /** The BODY component's text, with {{1}}, {{2}}, ... */
  body: string;
  rejectedReason: string | null;
  /** Why we cannot send it, or null. */
  unsupportedReason?: string | null;
}

export interface MediaSend {
  to: string;
  kind: 'image' | 'video' | 'document';
  data: Buffer;
  contentType: string;
  fileName: string;
  caption: string;
}

export interface WhatsappCloudApi {
  numberInfo(creds: WhatsappCredentials): Promise<WhatsappNumberInfo>;
  /** Every template of the WhatsApp Business account (all pages). */
  listTemplates(creds: WhatsappCredentials, wabaId: string): Promise<MetaTemplate[]>;
  sendTemplate(creds: WhatsappCredentials, message: TemplateSend): Promise<{ waMessageId: string }>;
  sendText(creds: WhatsappCredentials, to: string, body: string): Promise<{ waMessageId: string }>;
  /** Puts a file on WhatsApp and returns its media id (valid for 30 days). */
  uploadMedia(creds: WhatsappCredentials, data: Buffer, contentType: string, fileName: string): Promise<string>;
  /** Uploads the file to WhatsApp, then sends it. */
  sendMedia(creds: WhatsappCredentials, message: MediaSend): Promise<{ waMessageId: string }>;
}

export interface TemplateComponent {
  type?: string;
  format?: string;
  text?: string;
  buttons?: Array<{ type?: string; url?: string }>;
}

const FIXED_BUTTONS = new Set(['QUICK_REPLY', 'PHONE_NUMBER', 'URL']);

/** We send only the numbered values of the message text. Anything else that needs a value at send time cannot be sent. */
/** Templates with a file header are kept with one of these reasons: only the senders that have a file may use them. */
export const DOCUMENT_HEADER_REASON = 'It carries a PDF: send it from a campaign, or with the Payment receipt automation.';
const HEADER_REASONS: Record<HeaderKind, string> = {
  image: 'It carries a photo: send it from a campaign.',
  video: 'It carries a video: send it from a campaign.',
  document: DOCUMENT_HEADER_REASON,
};
/** The kind of file a template's header needs, from its stored reason. */
export function headerKind(reason: string | null): HeaderKind | null {
  return (Object.keys(HEADER_REASONS) as HeaderKind[]).find((k) => HEADER_REASONS[k] === reason) ?? null;
}

export function unsupportedReason(category: string, components: TemplateComponent[]): string | null {
  if (category === 'AUTHENTICATION') return 'Login code templates cannot be sent from here.';
  let header: HeaderKind | null = null;
  for (const c of components) {
    if (c.type === 'HEADER' && (c.format === 'DOCUMENT' || c.format === 'IMAGE' || c.format === 'VIDEO')) {
      header = c.format.toLowerCase() as HeaderKind;
      continue;
    }
    if (c.type === 'HEADER' && ((c.format && c.format !== 'TEXT') || c.text?.includes('{{'))) return 'Its header needs a location or changing text. Use a plain text, photo, video or PDF header.';
    if (c.type === 'BODY' && /\{\{\s*[^\d\s}]/.test(c.text ?? '')) return 'It uses named values. Use numbered values like {{1}}.';
    if (c.type === 'BUTTONS' && c.buttons?.some((b) => !FIXED_BUTTONS.has(b.type ?? '') || b.url?.includes('{{'))) return 'Its button needs a value. Use a fixed link, phone or quick reply button.';
    if (c.type && !['HEADER', 'BODY', 'FOOTER', 'BUTTONS'].includes(c.type)) return 'This kind of template cannot be sent from here.';
  }
  return header ? HEADER_REASONS[header] : null;
}

/**
 * A failed call. `retryable` says whether sending the same message again later may succeed
 * (rate limits, Meta outages, network) or never will (bad number, bad template, expired token).
 */
export class WhatsappApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'WhatsappApiError';
  }
}

/** Meta error codes worth another try later: throttling and temporary trouble on Meta's side. */
const RETRYABLE_META_CODES = new Set([4, 80007, 130429, 131000, 131016, 131048, 131056, 133004]);

/** Plain words for the codes an Admin will meet most, shown in the message log. */
const META_CODE_TEXT: Record<number, string> = {
  190: 'The access token has expired or was revoked. Connect WhatsApp again with a new token.',
  100: 'Meta refused the request (a wrong number id or value).',
  131026: 'This number cannot receive WhatsApp messages.',
  131047: 'More than 24 hours since the parent last wrote: only an approved template can be sent.',
  131051: 'This kind of message is not supported.',
  132000: 'The template needs a different number of values.',
  132001: 'The template does not exist in this language, or is not approved yet.',
  132015: 'The template is paused by Meta for low quality.',
  130429: 'Meta is limiting how fast we send. It will be retried.',
  131056: 'Too many messages to this number in a short time. It will be retried.',
  131050: 'This parent has stopped marketing messages from us on WhatsApp.',
};

function digitsOnly(e164: string): string {
  return e164.replace(/[^\d]/g, '');
}

/** The real client. `graphVersion` like "v23.0"; `fetchImpl` is injectable for tests. */
export class GraphWhatsappCloudApi implements WhatsappCloudApi {
  constructor(
    private readonly graphVersion: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly timeoutMs = 15_000,
  ) {}

  private async call<T>(creds: WhatsappCredentials, path: string, init: { method: 'GET' | 'POST'; body?: unknown; form?: FormData }): Promise<T> {
    let res: Response;
    try {
      res = await this.fetchImpl(`https://graph.facebook.com/${this.graphVersion}/${path}`, {
        method: init.method,
        headers: { authorization: `Bearer ${creds.accessToken}`, ...(init.body ? { 'content-type': 'application/json' } : {}) },
        ...(init.form ? { body: init.form } : init.body ? { body: JSON.stringify(init.body) } : {}),
        signal: AbortSignal.timeout(init.form ? this.timeoutMs * 6 : this.timeoutMs), // a file takes longer
      });
    } catch {
      throw new WhatsappApiError('NETWORK', 'Could not reach WhatsApp. It will be retried.', true);
    }
    const json = (await res.json().catch(() => ({}))) as { error?: { code?: number; message?: string } } & T;
    if (res.ok) return json;
    const code = json.error?.code;
    const retryable = res.status >= 500 || res.status === 429 || (code !== undefined && RETRYABLE_META_CODES.has(code));
    const text = (code !== undefined && META_CODE_TEXT[code]) || json.error?.message || `WhatsApp answered ${res.status}.`;
    throw new WhatsappApiError(code !== undefined ? String(code) : `HTTP_${res.status}`, text, retryable);
  }

  async numberInfo(creds: WhatsappCredentials): Promise<WhatsappNumberInfo> {
    const r = await this.call<{ display_phone_number?: string; verified_name?: string; quality_rating?: string }>(
      creds,
      `${encodeURIComponent(creds.phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating`,
      { method: 'GET' },
    );
    return { displayPhone: r.display_phone_number ?? null, verifiedName: r.verified_name ?? null, qualityRating: r.quality_rating ?? null };
  }

  async listTemplates(creds: WhatsappCredentials, wabaId: string): Promise<MetaTemplate[]> {
    type Page = {
      data?: Array<{ id?: string; name?: string; language?: string; category?: string; status?: string; rejected_reason?: string; components?: TemplateComponent[] }>;
      paging?: { cursors?: { after?: string }; next?: string };
    };
    const out: MetaTemplate[] = [];
    let after: string | undefined;
    // A cap on pages, so a Meta paging bug cannot loop forever (100 per page: 5,000 templates).
    for (let page = 0; page < 50; page += 1) {
      const r = await this.call<Page>(
        creds,
        `${encodeURIComponent(wabaId)}/message_templates?fields=id,name,language,category,status,rejected_reason,components&limit=100${after ? `&after=${encodeURIComponent(after)}` : ''}`,
        { method: 'GET' },
      );
      for (const t of r.data ?? []) {
        if (!t.name || !t.language) continue;
        out.push({
          metaId: t.id ?? '',
          name: t.name,
          language: t.language,
          category: t.category ?? 'UTILITY',
          status: t.status ?? 'PENDING',
          body: t.components?.find((c) => c.type === 'BODY')?.text ?? '',
          rejectedReason: t.rejected_reason && t.rejected_reason !== 'NONE' ? t.rejected_reason : null,
          unsupportedReason: unsupportedReason(t.category ?? 'UTILITY', t.components ?? []),
        });
      }
      after = r.paging?.next ? r.paging.cursors?.after : undefined;
      if (!after) break;
    }
    return out;
  }

  private async send(creds: WhatsappCredentials, payload: Record<string, unknown>): Promise<{ waMessageId: string }> {
    const r = await this.call<{ messages?: { id: string }[] }>(creds, `${encodeURIComponent(creds.phoneNumberId)}/messages`, {
      method: 'POST',
      body: { messaging_product: 'whatsapp', recipient_type: 'individual', ...payload },
    });
    const id = r.messages?.[0]?.id;
    if (!id) throw new WhatsappApiError('NO_MESSAGE_ID', 'WhatsApp accepted the request but gave no message id.', false);
    return { waMessageId: id };
  }

  async sendTemplate(creds: WhatsappCredentials, m: TemplateSend): Promise<{ waMessageId: string }> {
    const file = m.document
      ? { kind: 'document' as const, mediaId: await this.uploadMedia(creds, m.document.data, 'application/pdf', m.document.fileName), fileName: m.document.fileName }
      : m.header;
    const header = file
      ? [{ type: 'header', parameters: [{ type: file.kind, [file.kind]: { id: file.mediaId, ...(file.kind === 'document' ? { filename: file.fileName } : {}) } }] }]
      : [];
    const body = m.bodyParams.length ? [{ type: 'body', parameters: m.bodyParams.map((text) => ({ type: 'text', text })) }] : [];
    return this.send(creds, { to: digitsOnly(m.to), type: 'template', template: { name: m.name, language: { code: m.language }, components: [...header, ...body] } });
  }

  async uploadMedia(creds: WhatsappCredentials, data: Buffer, contentType: string, fileName: string): Promise<string> {
    const form = new FormData();
    form.set('messaging_product', 'whatsapp');
    form.set('type', contentType);
    form.set('file', new Blob([new Uint8Array(data)], { type: contentType }), fileName);
    const { id } = await this.call<{ id?: string }>(creds, `${encodeURIComponent(creds.phoneNumberId)}/media`, { method: 'POST', form });
    if (!id) throw new WhatsappApiError('NO_MEDIA_ID', 'WhatsApp did not accept the file.', false);
    return id;
  }

  sendText(creds: WhatsappCredentials, to: string, body: string): Promise<{ waMessageId: string }> {
    return this.send(creds, { to: digitsOnly(to), type: 'text', text: { preview_url: false, body } });
  }

  async sendMedia(creds: WhatsappCredentials, m: MediaSend): Promise<{ waMessageId: string }> {
    const id = await this.uploadMedia(creds, m.data, m.contentType, m.fileName);
    return this.send(creds, {
      to: digitsOnly(m.to),
      type: m.kind,
      [m.kind]: { id, ...(m.caption ? { caption: m.caption } : {}), ...(m.kind === 'document' ? { filename: m.fileName } : {}) },
    });
  }
}

/** Test fake: records what was sent; `failNext` makes the next call throw. */
export class MemoryWhatsappCloudApi implements WhatsappCloudApi {
  readonly sent: Array<{ kind: 'template' | 'text' | 'media'; to: string; name?: string; media?: MediaSend; document?: TemplateSend['document']; header?: TemplateSend['header']; bodyParams?: string[]; body?: string; waMessageId: string }> = [];
  readonly uploads: string[] = [];
  info: WhatsappNumberInfo = { displayPhone: '+91 98400 00000', verifiedName: 'Little Spartans', qualityRating: 'GREEN' };
  templates: MetaTemplate[] = [];
  private failures: WhatsappApiError[] = [];
  private seq = 0;

  /** Forgets what was sent and any failures still waiting. */
  reset(): void {
    this.sent.length = 0;
    this.uploads.length = 0;
    this.failures = [];
    this.templates = [];
  }

  failNext(error: WhatsappApiError): void {
    this.failures.push(error);
  }

  private maybeFail(): void {
    const next = this.failures.shift();
    if (next) throw next;
  }

  async numberInfo(): Promise<WhatsappNumberInfo> {
    this.maybeFail();
    return this.info;
  }

  async listTemplates(): Promise<MetaTemplate[]> {
    this.maybeFail();
    return this.templates;
  }

  async uploadMedia(_c: WhatsappCredentials, _data: Buffer, _contentType: string, fileName: string): Promise<string> {
    this.uploads.push(fileName);
    return `media.${this.uploads.length}`;
  }

  async sendTemplate(_c: WhatsappCredentials, m: TemplateSend): Promise<{ waMessageId: string }> {
    this.maybeFail();
    const waMessageId = `wamid.test.${++this.seq}`;
    this.sent.push({ kind: 'template', to: m.to, name: m.name, bodyParams: m.bodyParams, ...(m.document ? { document: m.document } : {}), ...(m.header ? { header: m.header } : {}), waMessageId });
    return { waMessageId };
  }

  async sendText(_c: WhatsappCredentials, to: string, body: string): Promise<{ waMessageId: string }> {
    this.maybeFail();
    const waMessageId = `wamid.test.${++this.seq}`;
    this.sent.push({ kind: 'text', to, body, waMessageId });
    return { waMessageId };
  }

  async sendMedia(_c: WhatsappCredentials, m: MediaSend): Promise<{ waMessageId: string }> {
    this.maybeFail();
    const waMessageId = `wamid.test.${++this.seq}`;
    this.sent.push({ kind: 'media', to: m.to, media: m, waMessageId });
    return { waMessageId };
  }
}

/**
 * Meta signs every webhook POST with the app secret: header `X-Hub-Signature-256: sha256=<hex HMAC of the raw body>`.
 * Compared in constant time; anything missing or malformed is a mismatch.
 */
export function verifyMetaSignature(rawBody: Buffer, header: string | undefined, appSecret: string): boolean {
  if (!header || !header.startsWith('sha256=')) return false;
  const given = Buffer.from(header.slice('sha256='.length), 'hex');
  const expected = createHmac('sha256', appSecret).update(rawBody).digest();
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** For tests and tools: the header value Meta would send for this body. */
export function metaSignature(rawBody: Buffer | string, appSecret: string): string {
  return `sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
}
