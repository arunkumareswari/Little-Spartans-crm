import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError } from '../../core/errors.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { addDays, dateToIso, todayIst, weekdayLabel } from '../../lib/time-ist.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { PaymentRepository } from '../payments/payment.repository.js';
import { addDay, cleanParam, paramCount, shortDate } from './whatsapp-campaign.service.js';
import type { WhatsappCampaignRepository } from './whatsapp-campaign.repository.js';
import type { AutomationMessage, Guardian, WhatsappAutomation, WhatsappAutomationKey, WhatsappAutomationRepository } from './whatsapp-automation.repository.js';

type Repos = { whatsappAutomations: WhatsappAutomationRepository; whatsappCampaigns: WhatsappCampaignRepository; payments: PaymentRepository; audit: AuditRepository };

export const AUTOMATION_KEYS = ['PAYMENT_RECEIPT', 'PACK_ACTIVATED', 'FEE_DUE_REMINDER', 'FEE_OVERDUE'] as const;

/** What each automation can put into a template's {{n}}. */
export const AUTOMATION_SOURCES: Record<WhatsappAutomationKey, readonly string[]> = {
  PAYMENT_RECEIPT: ['parent_name', 'kid_name', 'amount_paid', 'receipt_no', 'paid_for', 'period', 'paid_on', 'custom'],
  PACK_ACTIVATED: ['parent_name', 'kid_name', 'program', 'batch', 'location', 'class_days', 'first_class', 'custom'],
  FEE_DUE_REMINDER: ['parent_name', 'kid_name', 'program', 'due_amount', 'due_date', 'custom'],
  FEE_OVERDUE: ['parent_name', 'kid_name', 'program', 'due_amount', 'due_date', 'days_overdue', 'custom'],
};

/** Allowed offsets. The overdue list starts at 8 days (the Payments page's "overdue" is more than 7 days). */
const OFFSET_RANGE: Record<WhatsappAutomationKey, [number, number]> = {
  PAYMENT_RECEIPT: [0, 0],
  PACK_ACTIVATED: [0, 0],
  FEE_DUE_REMINDER: [0, 30],
  FEE_OVERDUE: [8, 60],
};

/** Daily checks run once a day from this IST hour, so reminders do not arrive at night. */
const DAILY_FROM_HOUR_IST = 9;
const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type ParamSpec = { source: string; text?: string | undefined };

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

const money = (n: number) => n.toLocaleString('en-IN');
const monthYear = (d: Date) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
function period(from: Date, to: Date): string {
  const a = monthYear(from);
  const b = monthYear(to);
  return a === b ? a : from.getUTCFullYear() === to.getUTCFullYear() ? `${MONTHS[from.getUTCMonth()]}–${b}` : `${a}–${b}`;
}
function clock12(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h! + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h! < 12 ? 'AM' : 'PM'}`;
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/**
 * WhatsApp automations: a receipt when a payment is recorded, a welcome when a pack is activated (events), and a
 * fee-due reminder and an overdue alert (a daily check). Each is off until the Admin picks an approved template.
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
    const bad = input.params.find((p) => !AUTOMATION_SOURCES[key].includes(p.source));
    if (bad) throw new BusinessRuleError('TEMPLATE_PARAMS', `"${bad.source}" cannot be used in this message.`);
    if (input.params.some((p) => p.source === 'custom' && !p.text?.trim())) throw new BusinessRuleError('TEMPLATE_PARAMS', 'Fill in the custom text.');
    if (input.enabled || input.templateName) {
      if (!input.templateName || !input.language) throw new BusinessRuleError('TEMPLATE_REQUIRED', 'Pick an approved template first.');
      const t = await this.uow.repos.whatsappCampaigns.findTemplate(input.templateName, input.language);
      if (!t) throw new BusinessRuleError('TEMPLATE_NOT_FOUND', 'This template is not in the list. Sync templates from Meta and try again.');
      if (t.status !== 'APPROVED') throw new BusinessRuleError('TEMPLATE_NOT_APPROVED', 'Only a template Meta has approved can be used.');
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

  private message(a: WhatsappAutomation, dedupeKey: string, parent: Guardian, values: Record<string, string>): AutomationMessage {
    const specs = (a.params as unknown as ParamSpec[]) ?? [];
    return {
      automation: a.key,
      dedupeKey,
      parentId: parent.id,
      phoneE164: parent.phoneE164,
      templateName: a.templateName!,
      templateLanguage: a.templateLanguage!,
      params: specs.map((p) => cleanParam(p.source === 'custom' ? (p.text ?? '') : (values[p.source] ?? ''))),
    };
  }

  private static live(a: WhatsappAutomation | undefined): a is WhatsappAutomation & { enabledAt: Date } {
    return !!a && a.enabled && !!a.enabledAt && !!a.templateName;
  }

  /** Receipts and welcome messages for payments and activations recorded since the automation was turned on. */
  async runEvents(limit = 50): Promise<number> {
    const rows = await this.uow.repos.whatsappAutomations.list();
    const receipt = rows.find((r) => r.key === 'PAYMENT_RECEIPT');
    const pack = rows.find((r) => r.key === 'PACK_ACTIVATED');
    const types = [
      ...(WhatsappAutomationService.live(receipt) ? ['PAYMENT_RECORDED'] : []),
      ...(WhatsappAutomationService.live(pack) ? ['ENROLMENT_ACTIVATED', 'ENROLMENT_RENEWED'] : []),
    ];
    if (types.length === 0) return 0;
    const since = new Date(Math.min(...[receipt, pack].filter(WhatsappAutomationService.live).map((a) => a.enabledAt.getTime())));
    return this.uow.run(async (repos) => {
      const events = await repos.whatsappAutomations.claimEvents(types, since, limit);
      const out: AutomationMessage[] = [];
      for (const e of events) {
        if (e.type === 'PAYMENT_RECORDED' && WhatsappAutomationService.live(receipt) && e.createdAt >= receipt.enabledAt) {
          const p = await repos.whatsappAutomations.payment(String(e.payload.paymentId));
          if (!p || p.status !== 'PAID') continue;
          for (const parent of p.parents.filter((g) => g.whatsappOptIn)) {
            out.push(this.message(receipt, `auto:PAYMENT_RECEIPT:${p.id}:${parent.id}`, parent, {
              parent_name: parent.fullName, kid_name: p.kidName, amount_paid: money(p.amountInr), receipt_no: p.receiptNo, paid_for: p.paidFor ?? 'Fees',
              period: period(p.periodFrom, p.periodTo), paid_on: shortDate(dateToIso(p.paidOn)),
            }));
          }
        }
        if (e.type !== 'PAYMENT_RECORDED' && WhatsappAutomationService.live(pack) && e.createdAt >= pack.enabledAt) {
          const en = await repos.whatsappAutomations.enrolment(String(e.payload.enrolmentId));
          // A pack enrolled as pending sends only when it is activated (that is its own event).
          if (!en || en.status !== 'ACTIVE') continue;
          for (const parent of en.parents.filter((g) => g.whatsappOptIn)) {
            out.push(this.message(pack, `auto:PACK_ACTIVATED:${en.id}:${parent.id}`, parent, {
              parent_name: parent.fullName, kid_name: en.kidName, program: en.programName, batch: en.batchName, location: en.centerName,
              class_days: `${en.daysOfWeek.map(weekdayLabel).join(', ')} ${clock12(en.startTime)}`, first_class: shortDate(dateToIso(en.firstSessionDate)),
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
    const rows = await this.uow.repos.whatsappAutomations.list();
    const due = rows.find((r) => r.key === 'FEE_DUE_REMINDER');
    const over = rows.find((r) => r.key === 'FEE_OVERDUE');
    const live = WhatsappAutomationService.live;
    if (!live(due) && !live(over)) {
      this.lastDaily = today;
      return 0;
    }
    const s = await this.uow.repos.payments.summary(today.slice(0, 7), today);
    type Hit = { a: WhatsappAutomation; childId: string; key: string; values: Record<string, string> };
    const hits: Hit[] = [];
    if (live(due)) {
      const enabledDay = todayIst(due.enabledAt);
      for (const k of s.renewals) {
        if (!k.paidUntil) continue;
        const dueDate = addDay(k.paidUntil);
        const daysLeft = daysBetween(today, dueDate);
        if (daysLeft < 0 || daysLeft > due.offsetDays || addDays(dueDate, -due.offsetDays) < enabledDay) continue;
        hits.push({ a: due, childId: k.childId, key: `auto:FEE_DUE_REMINDER:${k.childId}:${dueDate}`, values: { program: k.programName, due_amount: money(k.estMonthlyInr), due_date: shortDate(dueDate) } });
      }
    }
    if (live(over)) {
      const enabledDay = todayIst(over.enabledAt);
      for (const k of s.overdue) {
        if (k.daysOverdue < over.offsetDays) continue;
        const dueFrom = k.paidUntil ? addDay(k.paidUntil) : addDays(today, -k.daysOverdue);
        if (addDays(dueFrom, over.offsetDays) < enabledDay) continue;
        hits.push({
          a: over, childId: k.childId, key: `auto:FEE_OVERDUE:${k.childId}:${dueFrom}`,
          values: { program: k.programName, due_amount: money(k.estMonthlyInr), due_date: shortDate(dueFrom), days_overdue: String(k.daysOverdue) },
        });
      }
    }
    const kids = await this.uow.repos.whatsappAutomations.kids([...new Set(hits.map((h) => h.childId))]);
    const out: AutomationMessage[] = [];
    for (const h of hits) {
      const kid = kids.get(h.childId);
      if (!kid) continue;
      for (const parent of kid.parents.filter((g) => g.whatsappOptIn)) {
        out.push(this.message(h.a, `${h.key}:${parent.id}`, parent, { ...h.values, parent_name: parent.fullName, kid_name: kid.kidName }));
      }
    }
    const queued = await this.uow.repos.whatsappAutomations.enqueue(out, now);
    this.lastDaily = today;
    return queued;
  }
}
