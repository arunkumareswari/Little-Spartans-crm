import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError } from '../../core/errors.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { addDays, dateToIso, todayIst } from '../../lib/time-ist.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { PaymentRepository } from '../payments/payment.repository.js';
import type { SettingsRepository } from '../settings/settings.repository.js';
import { paramCount } from './whatsapp-campaign.service.js';
import { hasConsent } from './whatsapp-consent.js';
import { DOCUMENT_HEADER_REASON } from '../../integrations/whatsapp-cloud.js';
import { academyFrom, AUTOMATION_SOURCES, buildValues, mappingProblem, resolveParams, type ParamSpec, type VariableContext, type VariableValues } from './whatsapp-variables.js';
import type { WhatsappCampaignRepository } from './whatsapp-campaign.repository.js';
import type { AutomationMessage, Guardian, WhatsappAutomation, WhatsappAutomationKey, WhatsappAutomationRepository } from './whatsapp-automation.repository.js';

type Repos = { whatsappAutomations: WhatsappAutomationRepository; whatsappCampaigns: WhatsappCampaignRepository; payments: PaymentRepository; settings: SettingsRepository; audit: AuditRepository };

export const AUTOMATION_KEYS = ['PAYMENT_RECEIPT', 'PACK_ACTIVATED', 'FEE_DUE_REMINDER', 'FEE_OVERDUE', 'DEMO_BOOKED', 'DEMO_RESCHEDULED'] as const;

/** Allowed offsets. The overdue list starts at 8 days (the Payments page's "overdue" is more than 7 days). */
const OFFSET_RANGE: Record<WhatsappAutomationKey, [number, number]> = {
  PAYMENT_RECEIPT: [0, 0],
  PACK_ACTIVATED: [0, 0],
  FEE_DUE_REMINDER: [0, 30],
  FEE_OVERDUE: [8, 60],
  DEMO_BOOKED: [0, 0],
  DEMO_RESCHEDULED: [0, 0],
};

/** Daily checks run once a day from this IST hour, so reminders do not arrive at night. */
const DAILY_FROM_HOUR_IST = 9;
const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;

/** An automation that may send now, with its template's category (which decides the consent it needs). */
type Ready = WhatsappAutomation & { enabledAt: Date; category: string };

export interface AutomationView {
  key: WhatsappAutomationKey;
  enabled: boolean;
  enabledAt: Date | null;
  templateName: string | null;
  templateLanguage: string | null;
  params: ParamSpec[];
  offsetDays: number;
  sources: string[];
  /** The last 30 days. */
  last30: { queued: number; sent: number; delivered: number; read: number; failed: number };
}

/** Only the Payment receipt automation has a PDF for a template with a file header. */
const cannotSend = (key: WhatsappAutomationKey, reason: string | null) => !!reason && !(key === 'PAYMENT_RECEIPT' && reason === DOCUMENT_HEADER_REASON);

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/**
 * WhatsApp automations: a receipt when a payment is recorded, a welcome when a pack is activated (events), and a
 * fee-due reminder and an overdue alert (a daily check), and demo booked / demo date changed messages (events). Each is off until the Admin picks an approved template.
 * Only parents with WhatsApp consent get them; each message has a dedupe key, so nothing is sent twice.
 */
export class WhatsappAutomationService {
  private lastDaily: string | null = null;

  constructor(
    private readonly uow: UnitOfWork<Repos>,
    private readonly clock: Clock,
  ) {}

  async list(): Promise<AutomationView[]> {
    const repo = this.uow.repos.whatsappAutomations;
    const [rows, stats] = await Promise.all([repo.list(), repo.stats(new Date(this.clock.now().getTime() - 30 * 86_400_000))]);
    return AUTOMATION_KEYS.flatMap((key) => {
      const a = rows.find((r) => r.key === key);
      if (!a) return [];
      const n = (s: string[]) => stats.filter((x) => x.automation === key && s.includes(x.status)).reduce((t, x) => t + x.count, 0);
      return [{
        key,
        enabled: a.enabled,
        enabledAt: a.enabledAt,
        templateName: a.templateName,
        templateLanguage: a.templateLanguage,
        params: (a.params as unknown as ParamSpec[]) ?? [],
        offsetDays: a.offsetDays,
        sources: [...AUTOMATION_SOURCES[key]],
        last30: { queued: n(['QUEUED', 'SENDING']), sent: n(['SENT', 'DELIVERED', 'READ']), delivered: n(['DELIVERED', 'READ']), read: n(['READ']), failed: n(['FAILED']) },
      }];
    });
  }

  async update(
    actor: ActorContext,
    key: WhatsappAutomationKey,
    input: { enabled: boolean; templateName?: string | undefined; language?: string | undefined; params: ParamSpec[]; offsetDays?: number | undefined },
  ): Promise<AutomationView> {
    const before = await this.uow.repos.whatsappAutomations.find(key);
    if (!before) throw new BusinessRuleError('AUTOMATION_UNKNOWN', 'This automation does not exist.');
    const [min, max] = OFFSET_RANGE[key];
    const offsetDays = input.offsetDays ?? before.offsetDays;
    if (offsetDays < min || offsetDays > max) throw new BusinessRuleError('AUTOMATION_DAYS', min === max ? 'This automation has no days setting.' : `Pick between ${min} and ${max} days.`);
    const problem = mappingProblem(input.params, AUTOMATION_SOURCES[key]);
    if (problem) throw new BusinessRuleError('TEMPLATE_PARAMS', problem);
    if (input.enabled || input.templateName) {
      if (!input.templateName || !input.language) throw new BusinessRuleError('TEMPLATE_REQUIRED', 'Pick an approved template first.');
      const t = await this.uow.repos.whatsappCampaigns.findTemplate(input.templateName, input.language);
      if (!t) throw new BusinessRuleError('TEMPLATE_NOT_FOUND', 'This template is not in the list. Sync templates from Meta and try again.');
      if (t.status !== 'APPROVED') throw new BusinessRuleError('TEMPLATE_NOT_APPROVED', 'Only a template Meta has approved can be used.');
      if (cannotSend(key, t.unsupportedReason)) throw new BusinessRuleError('TEMPLATE_UNSUPPORTED', t.unsupportedReason!);
      if (input.params.length !== paramCount(t.body)) throw new BusinessRuleError('TEMPLATE_PARAMS', `This template needs ${paramCount(t.body)} value${paramCount(t.body) === 1 ? '' : 's'}.`);
    }
    const now = this.clock.now();
    const after = await this.uow.run(async (repos) => {
      const saved = await repos.whatsappAutomations.update(key, {
        enabled: input.enabled,
        // Turned on now: only what happens from now on sends. Already on: keep the original time.
        enabledAt: input.enabled ? (before.enabled && before.enabledAt ? before.enabledAt : now) : null,
        templateName: input.templateName ?? null,
        templateLanguage: input.templateName ? (input.language ?? null) : null,
        params: input.params,
        offsetDays,
        updatedBy: actor.userId,
      });
      await repos.audit.append(
        auditFrom(actor, {
          action: 'whatsapp.automation_update',
          entityType: 'whatsapp_automation',
          entityId: key,
          before: { enabled: before.enabled, templateName: before.templateName, offsetDays: before.offsetDays },
          after: { enabled: saved.enabled, templateName: saved.templateName, offsetDays: saved.offsetDays },
        }),
      );
      return saved;
    });
    return (await this.list()).find((v) => v.key === after.key)!;
  }

  private message(a: WhatsappAutomation, dedupeKey: string, parent: Guardian, context: VariableContext, leadId?: string): AutomationMessage {
    const v = resolveParams(a.params as unknown as ParamSpec[], buildValues({ ...context, parentName: parent.fullName }));
    return {
      automation: a.key,
      dedupeKey,
      parentId: leadId ? null : parent.id,
      leadId,
      phoneE164: parent.phoneE164,
      templateName: a.templateName!,
      templateLanguage: a.templateLanguage!,
      params: v.ok ? v.params : [],
      missing: v.ok ? undefined : v.missing,
    };
  }

  /**
   * The automations that are on and whose template can be sent as it is today. A template Meta paused, or one edited to
   * need other values, or a mapping saved with a value that is off now, waits: nothing is taken from the event list, so messages go once the Admin has fixed it.
   */
  private async ready(): Promise<Map<WhatsappAutomationKey, Ready>> {
    const out = new Map<WhatsappAutomationKey, Ready>();
    for (const a of await this.uow.repos.whatsappAutomations.list()) {
      if (!a.enabled || !a.enabledAt || !a.templateName || !a.templateLanguage) continue;
      const t = await this.uow.repos.whatsappCampaigns.findTemplate(a.templateName, a.templateLanguage);
      const specs = a.params as unknown as ParamSpec[];
      if (!t || t.status !== 'APPROVED' || cannotSend(a.key, t.unsupportedReason) || paramCount(t.body) !== specs.length || mappingProblem(specs, AUTOMATION_SOURCES[a.key])) continue;
      out.set(a.key, { ...a, enabledAt: a.enabledAt, category: t.category });
    }
    return out;
  }

  private async academy(repos: Repos): Promise<VariableContext['academy']> {
    return academyFrom(await repos.settings.get('academy_profile'));
  }

  /**
   * What a template sent by hand to this number can be filled with: one entry per kid and per enquiry, so two
   * children's details never mix in one message. A value we do not know is left out. Due dates follow the Payments page.
   */
  async valuesFor(phoneE164: string): Promise<{ name: string; enquiry: boolean; values: VariableValues }[]> {
    const [people, academy] = await Promise.all([this.uow.repos.whatsappAutomations.peopleOfPhone(phoneE164), this.academy(this.uow.repos)]);
    const today = todayIst(this.clock.now());
    return people.map(({ name, enquiry, parentName, programName, centerName, enrolment: e, payment: p, paidTo, demo }) => {
      const due = !e ? null : paidTo ? dateToIso(new Date(Date.UTC(paidTo.getUTCFullYear(), paidTo.getUTCMonth() + 1, 1))) : dateToIso(e.startDate);
      const late = due ? daysBetween(due, today) : 0;
      return {
        name,
        enquiry,
        values: buildValues({
          academy, parentName, kidNames: name ? [name] : [], programs: programName ? [programName] : [], locations: centerName ? [centerName] : [],
          batches: e ? [e.batchName] : [],
          classDays: e ? { daysOfWeek: e.daysOfWeek, startTime: e.startTime } : undefined,
          firstClass: e ? dateToIso(e.firstSessionDate) : undefined,
          payment: p ? { ...p, periodFrom: dateToIso(p.periodFrom), periodTo: dateToIso(p.periodTo), paidOn: dateToIso(p.paidOn) } : undefined,
          dueDates: [due],
          daysOverdue: late > 0 ? late : undefined,
          demo: demo ? { date: dateToIso(demo.demoDate), startTime: demo.startTime } : undefined,
        }),
      };
    });
  }

  /** Receipts, welcome and demo messages for what happened since the automation was turned on. */
  async runEvents(limit = 50): Promise<number> {
    const ready = await this.ready();
    const receipt = ready.get('PAYMENT_RECEIPT');
    const pack = ready.get('PACK_ACTIVATED');
    const demos = { DEMO_BOOKED: ready.get('DEMO_BOOKED'), DEMO_RESCHEDULED: ready.get('DEMO_RESCHEDULED') };
    const types = [
      ...(receipt ? ['PAYMENT_RECORDED'] : []),
      ...(pack ? ['ENROLMENT_ACTIVATED', 'ENROLMENT_RENEWED'] : []),
      ...(Object.keys(demos) as (keyof typeof demos)[]).filter((k) => demos[k]),
    ];
    if (types.length === 0) return 0;
    const since = new Date(Math.min(...[receipt, pack, demos.DEMO_BOOKED, demos.DEMO_RESCHEDULED].flatMap((a) => (a ? [a.enabledAt.getTime()] : []))));
    return this.uow.run(async (repos) => {
      const events = await repos.whatsappAutomations.claimEvents(types, since, limit);
      if (events.length === 0) return 0;
      const academy = await this.academy(repos);
      const out: AutomationMessage[] = [];
      for (const e of events) {
        if (e.type === 'PAYMENT_RECORDED' && receipt && e.createdAt >= receipt.enabledAt) {
          const p = await repos.whatsappAutomations.payment(String(e.payload.paymentId));
          if (!p || p.status !== 'PAID') continue;
          for (const parent of p.parents.filter((g) => hasConsent(g, receipt.category))) {
            out.push(this.message(receipt, `auto:PAYMENT_RECEIPT:${p.id}:${parent.id}`, parent, {
              academy, kidNames: [p.kidName],
              payment: { amountInr: p.amountInr, receiptNo: p.receiptNo, paidFor: p.paidFor, periodFrom: dateToIso(p.periodFrom), periodTo: dateToIso(p.periodTo), paidOn: dateToIso(p.paidOn) },
              startDate: p.startDate ? dateToIso(p.startDate) : undefined,
            }));
          }
        }
        if (e.type === 'DEMO_BOOKED' || e.type === 'DEMO_RESCHEDULED') {
          const a = demos[e.type];
          if (!a || e.createdAt < a.enabledAt) continue;
          const d = await repos.whatsappAutomations.demo(String(e.payload.demoId));
          // Cancelled or already held by now: nothing to confirm.
          if (!d || !d.booked || !hasConsent(d.contact, a.category)) continue;
          // One confirmation per demo; one message for every date change.
          const key = e.type === 'DEMO_BOOKED' ? `auto:DEMO_BOOKED:${d.id}` : `auto:DEMO_RESCHEDULED:${d.id}:${e.id}`;
          out.push(this.message(a, key, d.contact, {
            academy, kidNames: [d.kidName], programs: [d.programName], locations: [d.centerName], demo: { date: dateToIso(d.demoDate), startTime: d.startTime },
          }, d.leadId));
        }
        if ((e.type === 'ENROLMENT_ACTIVATED' || e.type === 'ENROLMENT_RENEWED') && pack && e.createdAt >= pack.enabledAt) {
          const en = await repos.whatsappAutomations.enrolment(String(e.payload.enrolmentId));
          // A pack enrolled as pending sends only when it is activated (that is its own event).
          if (!en || en.status !== 'ACTIVE') continue;
          for (const parent of en.parents.filter((g) => hasConsent(g, pack.category))) {
            out.push(this.message(pack, `auto:PACK_ACTIVATED:${en.id}:${parent.id}`, parent, {
              academy, kidNames: [en.kidName], programs: [en.programName], batches: [en.batchName], locations: [en.centerName],
              classDays: { daysOfWeek: en.daysOfWeek, startTime: en.startTime }, firstClass: dateToIso(en.firstSessionDate),
            }));
          }
        }
      }
      return repos.whatsappAutomations.enqueue(out, this.clock.now());
    });
  }

  /**
   * Once a day after 9 AM IST: fee-due reminders (N days before the due date) and overdue alerts (N days after).
   * Uses the Payments page's own lists. A due date whose reminder day was before the automation was turned on is
   * skipped, so turning it on does not message every parent who is already late.
   */
  async runDaily(): Promise<number> {
    const now = this.clock.now();
    const today = todayIst(now);
    if (new Date(now.getTime() + IST_OFFSET_MS).getUTCHours() < DAILY_FROM_HOUR_IST || this.lastDaily === today) return 0;
    const ready = await this.ready();
    const due = ready.get('FEE_DUE_REMINDER');
    const over = ready.get('FEE_OVERDUE');
    if (!due && !over) return 0;
    const s = await this.uow.repos.payments.summary(today.slice(0, 7), today);
    type Hit = { a: Ready; childId: string; key: string; context: VariableContext };
    const hits: Hit[] = [];
    if (due) {
      const enabledDay = todayIst(due.enabledAt);
      for (const k of s.renewals) {
        const dueDate = k.dueFrom;
        const daysLeft = daysBetween(today, dueDate);
        if (daysLeft < 0 || daysLeft > due.offsetDays || addDays(dueDate, -due.offsetDays) < enabledDay) continue;
        hits.push({ a: due, childId: k.childId, key: `auto:FEE_DUE_REMINDER:${k.childId}:${dueDate}`, context: { programs: [k.programName], dueDates: [dueDate] } });
      }
    }
    if (over) {
      const enabledDay = todayIst(over.enabledAt);
      for (const k of s.overdue) {
        if (k.daysOverdue < over.offsetDays) continue;
        if (addDays(k.dueFrom, over.offsetDays) < enabledDay) continue;
        hits.push({
          a: over, childId: k.childId, key: `auto:FEE_OVERDUE:${k.childId}:${k.dueFrom}`,
          context: { programs: [k.programName], dueDates: [k.dueFrom], daysOverdue: k.daysOverdue },
        });
      }
    }
    const kids = await this.uow.repos.whatsappAutomations.kids([...new Set(hits.map((h) => h.childId))]);
    const academy = hits.length > 0 ? await this.academy(this.uow.repos) : undefined;
    const out: AutomationMessage[] = [];
    for (const h of hits) {
      const kid = kids.get(h.childId);
      if (!kid) continue;
      for (const parent of kid.parents.filter((g) => hasConsent(g, h.a.category))) {
        out.push(this.message(h.a, `${h.key}:${parent.id}`, parent, { ...h.context, academy, kidNames: [kid.kidName] }));
      }
    }
    const queued = await this.uow.repos.whatsappAutomations.enqueue(out, now);
    this.lastDaily = today;
    return queued;
  }
}
