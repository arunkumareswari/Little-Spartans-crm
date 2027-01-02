import type { ActorContext, Clock } from '../../core/context.js';
import { DOCUMENT_HEADER_REASON, headerKind, type HeaderKind } from '../../integrations/whatsapp-cloud.js';
import { BusinessRuleError, CodedConflictError, NotFoundError } from '../../core/errors.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { WhatsappApiError } from '../../integrations/whatsapp-cloud.js';
import { isoToDate, todayIst } from '../../lib/time-ist.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { PaymentRepository } from '../payments/payment.repository.js';
import type { SettingsRepository } from '../settings/settings.repository.js';
import type { AudienceFilter, AudienceKid, CampaignRecipient, MessageCounts, RetargetTarget, WhatsappCampaign, WhatsappCampaignRepository, WhatsappTemplate } from './whatsapp-campaign.repository.js';
import { hasConsent, isMarketing } from './whatsapp-consent.js';
import type { OfferRepository } from '../offers/offer.repository.js';
import { academyFrom, buildValues, CAMPAIGN_SOURCES, cleanValue, mappingProblem, resolveParams, TEMPLATE_SOURCES, type ParamSpec, type Resolved, type VariableContext } from './whatsapp-variables.js';
import type { WhatsappAutomationRepository } from './whatsapp-automation.repository.js';
import type { WhatsappRepository } from './whatsapp.repository.js';
import type { WhatsappService } from './whatsapp.service.js';

type Repos = { whatsappAutomations: WhatsappAutomationRepository; offers: OfferRepository; whatsapp: WhatsappRepository; whatsappCampaigns: WhatsappCampaignRepository; payments: PaymentRepository; settings: SettingsRepository; audit: AuditRepository };

/** How far ahead a campaign can be scheduled. */
const MAX_SCHEDULE_DAYS = 90;
/** A time this far in the past still counts as "now" (the Admin took a minute on the review step). */
const PAST_GRACE_MS = 5 * 60_000;
/**
 * A scheduled campaign this late (the server was down at its time) is not sent on its own: parents may have been
 * told another way meanwhile, or the message may be stale ("fee due tomorrow"). It is PAUSED for the Admin instead.
 */
export const LATE_PAUSE_MS = 60 * 60_000;
const RETARGET_LABEL: Record<RetargetTarget, string> = { FAILED: 'Failed', NOT_READ: 'Not read', NOT_REPLIED: 'No reply' };

const TEMPLATE_STATUS: Record<string, WhatsappTemplate['status']> = {
  APPROVED: 'APPROVED',
  PENDING: 'PENDING',
  IN_APPEAL: 'PENDING',
  REJECTED: 'REJECTED',
  PAUSED: 'PAUSED',
  LIMIT_EXCEEDED: 'PAUSED',
};

const FEE_LABEL = { not_paid: 'Fee not paid this month', overdue: 'Fee overdue', renewal: 'Pack ends in 30 days' } as const;
const KID_LABEL = { ACTIVE: 'Active kids', PENDING: 'Pending payment', ALL: 'Active and pending' } as const;
const usesOffer = (params: ParamSpec[]) => params.some((p) => p.source.startsWith('offer_'));
const usesDues = (params: ParamSpec[]) => params.some((p) => p.source === 'due_date');

/** The highest {{n}} in a template body: how many values it needs. */
export function paramCount(body: string): number {
  let max = 0;
  for (const m of body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)) max = Math.max(max, Number(m[1]));
  return max;
}

interface Recipient {
  parentId: string;
  /** Set when this message is about one kid only. */
  childId?: string | undefined;
  phoneE164: string;
  parentName: string;
  kids: AudienceKid[];
}

/** Who a campaign would reach. `recipients` are those it can really be sent to. */
export interface CampaignPreview {
  recipients: number;
  skippedNoConsent: number;
  skippedPaused: number;
  /** Parents with consent we have no data for, and which values those are. */
  skippedMissing: number;
  missing: string[];
  sample: { parentName: string; values: string[] } | null;
}

export interface CampaignView {
  id: string;
  name: string;
  audienceLabel: string;
  templateName: string;
  templateLanguage: string;
  /** SENDING / COMPLETED come from the messages of a STARTED campaign. */
  status: 'SCHEDULED' | 'SENDING' | 'COMPLETED' | 'CANCELLED' | 'PAUSED';
  pausedReason: string | null;
  retargetOfId: string | null;
  scheduledAt: Date;
  startedAt: Date | null;
  recipientCount: number;
  skippedCount: number;
  /** Cumulative: a read message also counts as sent and delivered. */
  counts: { queued: number; sent: number; delivered: number; read: number; replied: number; failed: number };
  createdAt: Date;
}

export interface TemplateView {
  name: string;
  language: string;
  category: string;
  status: WhatsappTemplate['status'];
  body: string;
  paramCount: number;
  rejectedReason: string | null;
  unsupportedReason: string | null;
  /** Its PDF header is also what the Payment receipt automation fills. */
  needsDocument: boolean;
  /** The file a campaign must attach, or null. */
  header: HeaderKind | null;
  /** The file saved on the template, or null. */
  fileName: string | null;
  /** The automations that are on and send this template. */
  automations: string[];
  /** An automation that is on uses this file template: nobody may add a file or send it by campaign. */
  fileLocked: boolean;
  /** The saved values, or empty. */
  params: ParamSpec[];
  syncedAt: Date;
}

const LOCKED = 'An automation that is on uses this template, so a file cannot be added to it.';

function toTemplateView(t: WhatsappTemplate, automations: string[] = []): TemplateView {
  return { automations, fileLocked: headerKind(t.unsupportedReason) !== null && automations.length > 0, name: t.name, language: t.language, category: t.category, status: t.status, body: t.body, paramCount: t.paramCount, rejectedReason: t.rejectedReason, unsupportedReason: t.unsupportedReason, needsDocument: t.unsupportedReason === DOCUMENT_HEADER_REASON, header: headerKind(t.unsupportedReason), fileName: t.mediaName, params: (t.params as ParamSpec[] | null) ?? [], syncedAt: t.syncedAt };
}

function toCampaignView(c: WhatsappCampaign, n: MessageCounts = {}): CampaignView {
  const read = n.READ ?? 0;
  const delivered = (n.DELIVERED ?? 0) + read;
  const queued = (n.QUEUED ?? 0) + (n.SENDING ?? 0);
  const status = c.status === 'STARTED' ? (queued > 0 ? 'SENDING' : 'COMPLETED') : c.status;
  return {
    id: c.id,
    name: c.name,
    audienceLabel: c.audienceLabel,
    templateName: c.templateName,
    templateLanguage: c.templateLanguage,
    status,
    pausedReason: c.pausedReason,
    retargetOfId: c.retargetOfId,
    scheduledAt: c.scheduledAt,
    startedAt: c.startedAt,
    recipientCount: c.recipientCount,
    skippedCount: c.skippedCount,
    counts: { queued, sent: (n.SENT ?? 0) + delivered, delivered, read, replied: n.REPLIED ?? 0, failed: n.FAILED ?? 0 },
    createdAt: c.createdAt,
  };
}

/**
 * WhatsApp phase 2: the approved-template list (synced from Meta) and campaigns: one template to a filtered group
 * of parents, now or later. Only parents with WhatsApp consent get it; a parent with two kids gets one message.
 */
export class WhatsappCampaignService {
  constructor(
    private readonly uow: UnitOfWork<Repos>,
    private readonly whatsapp: WhatsappService,
    private readonly clock: Clock,
  ) {}

  async templates(): Promise<TemplateView[]> {
    const on = (await this.uow.repos.whatsappAutomations.list()).filter((a) => a.enabled);
    return (await this.uow.repos.whatsappCampaigns.templates()).map((t) => toTemplateView(t, on.filter((a) => a.templateName === t.name && a.templateLanguage === t.language).map((a) => a.key)));
  }

  /** True while an automation that is on uses this file template. */
  private async fileLocked(name: string, language: string): Promise<boolean> {
    return (await this.templates()).some((t) => t.name === name && t.language === language && t.fileLocked);
  }

  /** Replaces our list with Meta's: new ones appear, changed statuses update, deleted ones go. */
  async syncTemplates(actor: ActorContext): Promise<TemplateView[]> {
    const account = await this.whatsapp.activeAccount();
    if (!account) throw new BusinessRuleError('WHATSAPP_NOT_CONNECTED', 'Connect WhatsApp first.');
    let list;
    try {
      list = await this.whatsapp.api.listTemplates(account.creds, account.wabaId);
    } catch (error) {
      throw new BusinessRuleError('WHATSAPP_SYNC_FAILED', error instanceof WhatsappApiError ? error.message : 'Could not get the templates from WhatsApp.');
    }
    const at = this.clock.now();
    await this.uow.run(async (repos) => {
      await repos.whatsappCampaigns.replaceTemplates(
        list.map((t) => ({
          metaId: t.metaId || null,
          name: t.name,
          language: t.language,
          category: t.category,
          status: TEMPLATE_STATUS[t.status] ?? 'DISABLED',
          body: t.body,
          paramCount: paramCount(t.body),
          rejectedReason: t.rejectedReason,
          unsupportedReason: t.unsupportedReason ?? null,
        })),
        at,
      );
      await repos.audit.append(auditFrom(actor, { action: 'whatsapp.templates_sync', entityType: 'whatsapp_template', entityId: 'all', after: { count: list.length } }));
    });
    return this.templates();
  }

  /** Saves which value goes into each {{n}}, so campaigns and automations start with it. */
  async saveMapping(actor: ActorContext, input: { name: string; language: string; params: ParamSpec[]; file?: { name: string; data: string } | undefined }): Promise<TemplateView[]> {
    const t = await this.uow.repos.whatsappCampaigns.findTemplate(input.name, input.language);
    if (!t) throw new BusinessRuleError('TEMPLATE_NOT_FOUND', 'This template is not in the list. Sync templates from Meta and try again.');
    if (t.unsupportedReason && !headerKind(t.unsupportedReason)) throw new BusinessRuleError('TEMPLATE_UNSUPPORTED', t.unsupportedReason);
    if (input.params.length !== t.paramCount) throw new BusinessRuleError('TEMPLATE_PARAMS', `This template needs ${t.paramCount} value${t.paramCount === 1 ? '' : 's'}.`);
    const problem = mappingProblem(input.params, TEMPLATE_SOURCES);
    if (problem) throw new BusinessRuleError('TEMPLATE_PARAMS', problem);
    const header = headerKind(t.unsupportedReason);
    if (input.file && !header) throw new BusinessRuleError('CAMPAIGN_FILE_NOT_USED', 'This template has no file header. Remove the file.');
    if (input.file && (await this.fileLocked(t.name, t.language))) throw new BusinessRuleError('TEMPLATE_IN_AUTOMATION', LOCKED);
    const media = input.file ? await this.whatsapp.saveCampaignFile(input.file, header!) : undefined;
    await this.uow.run(async (repos) => {
      await repos.whatsappCampaigns.saveTemplateParams(t.id, input.params, media);
      await repos.audit.append(auditFrom(actor, { action: 'whatsapp.template_mapping', entityType: 'whatsapp_template', entityId: t.id, after: { name: t.name, params: input.params, ...(media ? { file: media.name } : {}) } }));
    });
    return this.templates();
  }

  /** The file saved on a template, for its preview. */
  async templateFile(name: string, language: string): Promise<{ data: Buffer; contentType: string; name: string }> {
    const t = await this.uow.repos.whatsappCampaigns.findTemplate(name, language);
    const data = t?.mediaKey ? await this.whatsapp.readFile(t.mediaKey) : null;
    if (!data) throw new NotFoundError('Template file', name);
    return { data, contentType: t!.mediaType!, name: t!.mediaName! };
  }

  /** The parents a filter reaches for a template of this category, with what each would need for the template values. */
  private async resolve(repos: Repos, f: AudienceFilter, category: string | null | undefined, needDues: boolean): Promise<{ recipients: Recipient[]; skipped: number; paused: number; dues: Map<string, string>; academy: VariableContext['academy'] }> {
    const now = this.clock.now();
    const today = todayIst(now);
    let kids = await repos.whatsappCampaigns.audienceKids(f, isoToDate(today));
    /** Kid → the day their fee is due. A kid paid up for more than 30 days has none. */
    const dues = new Map<string, string>();
    if (f.fee || needDues) {
      // The same numbers as the Payments page: kids not paid this month, overdue (7+ days), packs ending in 30 days.
      const s = await repos.payments.summary(today.slice(0, 7), today);
      const chosen = f.fee === 'not_paid' ? s.notPaid : f.fee === 'overdue' ? s.overdue : f.fee === 'renewal' ? s.renewals : null;
      if (chosen) {
        const ids = new Set(chosen.map((k) => k.childId));
        kids = kids.filter((k) => ids.has(k.childId));
      }
      for (const k of [...(chosen ?? []), ...s.overdue, ...s.notPaid, ...s.renewals]) if (!dues.has(k.childId)) dues.set(k.childId, k.dueFrom);
    }
    const byParent = new Map<string, Recipient & { optIn: boolean; paused: boolean }>();
    for (const k of kids) {
      const r = byParent.get(k.parent.id) ?? { parentId: k.parent.id, phoneE164: k.parent.phoneE164, parentName: k.parent.fullName, kids: [], optIn: hasConsent(k.parent, category), paused: !!k.parent.whatsappCampaignsPausedAt };
      if (!r.kids.some((x) => x.childId === k.childId && x.batchName === k.batchName)) r.kids.push(k);
      byParent.set(k.parent.id, r);
    }
    const all = [...byParent.values()];
    const reachable = all.filter((r) => r.optIn && !r.paused);
    // One per kid: the same parent, once for each kid, with only that kid's details.
    const messages = f.perKid
      ? reachable.flatMap((r) => [...new Set(r.kids.map((k) => k.childId))].map((childId) => ({ ...r, childId, kids: r.kids.filter((k) => k.childId === childId) })))
      : reachable;
    const only = f.childIds ? new Set(f.childIds) : null;
    return {
      recipients: only ? messages.filter((r) => r.childId && only.has(r.childId)) : messages,
      skipped: all.filter((r) => !r.optIn).length,
      paused: all.filter((r) => r.optIn && r.paused).length,
      dues,
      academy: academyFrom(await repos.settings.get('academy_profile')),
    };
  }

  /** The offer's values while it can still be announced on the sending day, else nothing. */
  private async offer(repos: Repos, id: string | undefined, at: Date): Promise<VariableContext['offer']> {
    const o = id ? await repos.offers.findById(id) : null;
    if (!o || o.status !== 'ACTIVE' || (o.endsOn && o.endsOn < todayIst(at))) return undefined;
    return { name: o.name, percent: o.discountType === 'PERCENT', value: o.discountValue, endsOn: o.endsOn, code: o.promoCode };
  }

  private resolveFor(r: Recipient, params: ParamSpec[], dues: Map<string, string>, academy: VariableContext['academy'], offer?: VariableContext['offer']): Resolved {
    return resolveParams(params, buildValues({
      parentName: r.parentName,
      kidNames: r.kids.map((k) => k.firstName),
      programs: r.kids.map((k) => k.programName),
      batches: r.kids.map((k) => k.batchName),
      locations: r.kids.map((k) => k.centerName),
      dueDates: [...new Set(r.kids.map((k) => k.childId))].map((id) => dues.get(id) ?? null),
      academy,
      offer,
    }));
  }

  /** How many parents a filter reaches now, how many cannot get it and why, and the values the first one would get. */
  async preview(f: AudienceFilter, params: ParamSpec[] = [], template?: { name: string; language: string }): Promise<CampaignPreview> {
    const problem = mappingProblem(params.filter((p) => p.source !== 'custom'), CAMPAIGN_SOURCES);
    if (problem) throw new BusinessRuleError('TEMPLATE_PARAMS', problem);
    // Custom text the Admin is still typing does not count as missing.
    const specs = params.map((p) => (p.source === 'custom' && !cleanValue(p.text) ? { ...p, text: '…' } : p));
    // Before a template is picked, count the parents who agreed to service messages.
    const category = template ? (await this.uow.repos.whatsappCampaigns.findTemplate(template.name, template.language))?.category : 'UTILITY';
    const { recipients, skipped, paused, dues, academy } = await this.resolve(this.uow.repos, f, category, usesDues(params));
    const offer = await this.offer(this.uow.repos, f.offerId, this.clock.now());
    const resolved = recipients.map((r) => ({ parentName: r.parentName, result: this.resolveFor(r, specs, dues, academy, offer) }));
    const missing = resolved.flatMap((r) => (r.result.ok ? [] : [r.result.missing]));
    const first = resolved.find((r) => r.result.ok);
    return {
      recipients: resolved.length - missing.length,
      skippedNoConsent: skipped,
      skippedPaused: paused,
      skippedMissing: missing.length,
      missing: [...new Set(missing.flat())],
      sample: first?.result.ok ? { parentName: first.parentName, values: first.result.params } : null,
    };
  }

  private async label(f: AudienceFilter): Promise<string> {
    const n = await this.uow.repos.whatsappCampaigns.filterNames(f);
    return [n.center ?? 'All locations', n.program, n.batch, KID_LABEL[f.kidStatus], f.fee ? FEE_LABEL[f.fee] : null, f.perKid ? 'One per kid' : null].filter(Boolean).join(' · ');
  }

  async create(
    actor: ActorContext,
    input: { name: string; audience: AudienceFilter; templateName: string; language: string; params: ParamSpec[]; scheduledAt?: Date | undefined; file?: { name: string; data: string } | undefined },
    retarget?: { of: WhatsappCampaign; target: RetargetTarget },
  ): Promise<CampaignView> {
    if (!(await this.whatsapp.activeAccount())) throw new BusinessRuleError('WHATSAPP_NOT_CONNECTED', 'Connect WhatsApp first.');
    const template = await this.uow.repos.whatsappCampaigns.findTemplate(input.templateName, input.language);
    if (!template) throw new BusinessRuleError('TEMPLATE_NOT_FOUND', 'This template is not in the list. Sync templates from Meta and try again.');
    if (template.status !== 'APPROVED') throw new BusinessRuleError('TEMPLATE_NOT_APPROVED', 'Only a template Meta has approved can be sent.');
    const header = headerKind(template.unsupportedReason);
    if (template.unsupportedReason && !header) throw new BusinessRuleError('TEMPLATE_UNSUPPORTED', template.unsupportedReason);
    const onTemplate = template.mediaKey ? { key: template.mediaKey, type: template.mediaType!, name: template.mediaName! } : undefined;
    if (header && (await this.fileLocked(template.name, template.language))) throw new BusinessRuleError('TEMPLATE_IN_AUTOMATION', LOCKED);
    // Sending again carries the same file.
    const earlier = retarget?.of.mediaKey ? { key: retarget.of.mediaKey, type: retarget.of.mediaType!, name: retarget.of.mediaName! } : undefined;
    if (header && !input.file && !earlier && !onTemplate) throw new BusinessRuleError('CAMPAIGN_FILE_NEEDED', 'This template needs a file. Attach it and try again.');
    if (!header && input.file) throw new BusinessRuleError('CAMPAIGN_FILE_NOT_USED', 'This template has no file header. Remove the file.');
    if (input.params.length !== template.paramCount) {
      throw new BusinessRuleError('TEMPLATE_PARAMS', `This template needs ${template.paramCount} value${template.paramCount === 1 ? '' : 's'}.`);
    }
    const problem = mappingProblem(input.params, CAMPAIGN_SOURCES);
    if (problem) throw new BusinessRuleError('TEMPLATE_PARAMS', problem);
    const now = this.clock.now();
    const at = input.scheduledAt ?? now;
    if (at.getTime() < now.getTime() - PAST_GRACE_MS) throw new BusinessRuleError('SCHEDULE_IN_PAST', 'That time has passed. Pick a later time.');
    if (at.getTime() > now.getTime() + MAX_SCHEDULE_DAYS * 86_400_000) throw new BusinessRuleError('SCHEDULE_TOO_FAR', `Schedule within ${MAX_SCHEDULE_DAYS} days.`);
    if (usesOffer(input.params)) {
      if (!isMarketing(template.category)) throw new BusinessRuleError('OFFER_NEEDS_MARKETING', 'An offer is marketing: pick a Marketing template.');
      if (!(await this.offer(this.uow.repos, input.audience.offerId, at))) throw new BusinessRuleError('OFFER_NOT_AVAILABLE', 'Pick an offer that is active and has not ended on the sending day.');
    }
    const { recipients } = await this.resolve(this.uow.repos, input.audience, template.category, false);
    if (recipients.length === 0) throw new BusinessRuleError('AUDIENCE_EMPTY', 'No parent in this group can get it: no WhatsApp consent, or campaigns are paused for them.');

    const media = header ? (input.file ? await this.whatsapp.saveCampaignFile(input.file, header) : (earlier ?? onTemplate)) : undefined;

    const campaign = await this.uow.run(async (repos) => {
      const c = await repos.whatsappCampaigns.create({
        name: input.name,
        audience: input.audience,
        audienceLabel: retarget ? `${RETARGET_LABEL[retarget.target]} of "${retarget.of.name}"` : await this.label(input.audience),
        retargetOfId: retarget?.of.id,
        retargetTarget: retarget?.target,
        templateName: template.name,
        templateLanguage: template.language,
        params: input.params,
        scheduledAt: at,
        media,
        createdBy: actor.userId,
        at: now,
      });
      await repos.audit.append(
        auditFrom(actor, { action: 'whatsapp.campaign_create', entityType: 'whatsapp_campaign', entityId: c.id, after: { name: c.name, templateName: c.templateName, scheduledAt: at.toISOString(), audience: input.audience } }),
      );
      return c;
    });
    if (at.getTime() <= now.getTime()) await this.start(campaign.id);
    return this.view(campaign.id);
  }

  /**
   * Queues a campaign's messages: claim (SCHEDULED → STARTED), find the parents as of now, queue one message each,
   * all in one transaction, so a crash leaves it SCHEDULED to be tried again, never half queued.
   */
  async start(id: string): Promise<boolean> {
    return this.uow.run(async (repos) => {
      const now = this.clock.now();
      if (!(await repos.whatsappCampaigns.markStarted(id, now))) return false;
      const c = (await repos.whatsappCampaigns.findById(id))!;
      const params = c.params as unknown as ParamSpec[];
      const template = await repos.whatsappCampaigns.findTemplate(c.templateName, c.templateLanguage);
      const resolved = await this.resolve(repos, c.audience as unknown as AudienceFilter, template?.category, usesDues(params));
      const { dues, academy } = resolved;
      const offer = await this.offer(repos, (c.audience as unknown as AudienceFilter).offerId, now);
      let { recipients } = resolved;
      let skipped = resolved.skipped + resolved.paused;
      // A marketing template is not sent to parents who told WhatsApp to stop our marketing messages.
      if (isMarketing(template?.category)) {
        const stopped = await repos.whatsappCampaigns.marketingStopped(recipients.map((r) => r.phoneE164));
        skipped += recipients.filter((r) => stopped.has(r.phoneE164)).length;
        recipients = recipients.filter((r) => !stopped.has(r.phoneE164));
      }
      await repos.whatsappCampaigns.queueMessages(
        c,
        recipients.map((r) => {
          const v = this.resolveFor(r, params, dues, academy, offer);
          return { parentId: r.parentId, childId: r.childId, phoneE164: r.phoneE164, params: v.ok ? v.params : [], missing: v.ok ? undefined : v.missing };
        }),
        skipped,
        c.createdBy,
        now,
      );
      return true;
    });
  }

  /** For the sender loop: starts scheduled campaigns whose time has come. Returns how many started. */
  async startDue(): Promise<number> {
    let started = 0;
    const now = this.clock.now();
    for (const c of await this.uow.repos.whatsappCampaigns.due(now, 5)) {
      if (now.getTime() - c.scheduledAt.getTime() > LATE_PAUSE_MS) {
        await this.uow.repos.whatsappCampaigns.markPaused(
          c.id,
          `It was due ${Math.round((now.getTime() - c.scheduledAt.getTime()) / 60_000)} minutes ago and did not start in time. Check it is still right, then resume or cancel it.`,
        );
        continue;
      }
      if (await this.start(c.id)) started += 1;
    }
    return started;
  }

  /** Starts a PAUSED campaign now, after the Admin checked it is still right. */
  async resume(actor: ActorContext, id: string, reason: string): Promise<CampaignView> {
    const c = await this.uow.repos.whatsappCampaigns.findById(id);
    if (!c) throw new NotFoundError('Campaign', id);
    if (c.status !== 'PAUSED') throw new CodedConflictError('CAMPAIGN_NOT_PAUSED', 'Only a paused campaign can be resumed.');
    if (!(await this.whatsapp.activeAccount())) throw new BusinessRuleError('WHATSAPP_NOT_CONNECTED', 'Connect WhatsApp first.');
    await this.start(id);
    await this.uow.repos.audit.append(auditFrom(actor, { action: 'whatsapp.campaign_resume', entityType: 'whatsapp_campaign', entityId: id, reason }));
    return this.view(id);
  }

  /** A new campaign with the same message to some parents of a sent one: those it failed for, who did not read or did not reply. */
  async retarget(actor: ActorContext, id: string, input: { target: RetargetTarget; name?: string | undefined; scheduledAt?: Date | undefined }): Promise<CampaignView> {
    const c = await this.uow.repos.whatsappCampaigns.findById(id);
    if (!c) throw new NotFoundError('Campaign', id);
    if (c.status !== 'STARTED') throw new BusinessRuleError('CAMPAIGN_NOT_SENT', 'Only a campaign that was sent can be sent again.');
    const again = await this.uow.repos.whatsappCampaigns.retargetParents(id, input.target);
    const parentIds = [...new Set(again.map((r) => r.parentId))];
    const childIds = again.flatMap((r) => (r.childId ? [r.childId] : []));
    if (parentIds.length === 0) throw new BusinessRuleError('RETARGET_EMPTY', 'No parent matches, so there is nobody to send it to again.');
    return this.create(
      actor,
      {
        name: input.name?.trim() || `${c.name} (again: ${RETARGET_LABEL[input.target].toLowerCase()})`.slice(0, 80),
        audience: { ...(c.audience as unknown as AudienceFilter), parentIds, ...(childIds.length ? { childIds } : {}) },
        templateName: c.templateName,
        language: c.templateLanguage,
        params: c.params as unknown as ParamSpec[],
        scheduledAt: input.scheduledAt,
      },
      { of: c, target: input.target },
    );
  }

  /** Stops (or allows again) campaigns to one parent. One-to-one messages such as receipts are not affected. */
  async setParentCampaignsPaused(actor: ActorContext, parentId: string, paused: boolean, reason: string): Promise<{ parentId: string; campaignsPaused: boolean }> {
    const p = await this.uow.repos.whatsappCampaigns.parentExists(parentId);
    if (!p) throw new NotFoundError('Parent', parentId);
    if (paused !== !!p.whatsappCampaignsPausedAt) {
      await this.uow.run(async (repos) => {
        await repos.whatsappCampaigns.setCampaignsPaused(parentId, paused ? this.clock.now() : null, paused ? actor.userId : null);
        await repos.audit.append(
          auditFrom(actor, { action: paused ? 'whatsapp.parent_campaigns_pause' : 'whatsapp.parent_campaigns_resume', entityType: 'parent', entityId: parentId, reason }),
        );
      });
    }
    return { parentId, campaignsPaused: paused };
  }

  /** Stops a campaign: a scheduled one never starts; a sending one stops what is still queued. */
  async cancel(actor: ActorContext, id: string, reason: string): Promise<CampaignView> {
    const c = await this.uow.repos.whatsappCampaigns.findById(id);
    if (!c) throw new NotFoundError('Campaign', id);
    await this.uow.run(async (repos) => {
      const now = this.clock.now();
      if (!(await repos.whatsappCampaigns.cancel(id, actor.userId, now))) throw new CodedConflictError('CAMPAIGN_CANCELLED', 'This campaign is already cancelled.');
      const stopped = await repos.whatsappCampaigns.failQueued(id, now);
      await repos.audit.append(auditFrom(actor, { action: 'whatsapp.campaign_cancel', entityType: 'whatsapp_campaign', entityId: id, before: { status: c.status }, after: { stoppedMessages: stopped }, reason }));
    });
    return this.view(id);
  }

  async view(id: string): Promise<CampaignView> {
    const c = await this.uow.repos.whatsappCampaigns.findById(id);
    if (!c) throw new NotFoundError('Campaign', id);
    return toCampaignView(c, (await this.uow.repos.whatsappCampaigns.counts([id])).get(id));
  }

  /** Every parent of a campaign with how far their message got, for the insights page. */
  async recipients(id: string): Promise<{ campaign: CampaignView; items: CampaignRecipient[] }> {
    const campaign = await this.view(id);
    return { campaign, items: await this.uow.repos.whatsappCampaigns.recipients(id) };
  }

  async list(): Promise<CampaignView[]> {
    const rows = await this.uow.repos.whatsappCampaigns.list(100);
    const counts = await this.uow.repos.whatsappCampaigns.counts(rows.map((r) => r.id));
    return rows.map((r) => toCampaignView(r, counts.get(r.id)));
  }
}
