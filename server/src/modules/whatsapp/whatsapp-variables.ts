import { weekdayLabel } from '../../lib/time-ist.js';

/**
 * Every value a WhatsApp template can be filled with, in one place, for campaigns and automations alike.
 * The keys are saved in campaigns and automations, so an existing key is never renamed.
 */
export const VARIABLES = {
  parent_name: { label: 'Parent name' },
  kid_name: { label: 'Kid name' },
  program: { label: 'Program' },
  batch: { label: 'Batch' },
  location: { label: 'Location' },
  class_days: { label: 'Class days and time' },
  first_class: { label: 'First class date' },
  amount_paid: { label: 'Amount paid' },
  receipt_no: { label: 'Receipt number' },
  paid_for: { label: 'Paid for (plan)' },
  start_date: { label: 'Plan start date' },
  period: { label: 'Months paid for' },
  paid_on: { label: 'Paid on' },
  // Off until the real outstanding balance is worked out: today we only have an estimated monthly fee.
  due_amount: { label: 'Due amount', off: 'The due amount cannot be sent yet: the exact balance is not worked out.' },
  due_date: { label: 'Due date' },
  days_overdue: { label: 'Days overdue' },
  offer_name: { label: 'Offer name' },
  offer_discount: { label: 'Offer discount' },
  offer_ends: { label: 'Offer last date' },
  offer_code: { label: 'Offer code' },
  demo_date: { label: 'Demo date' },
  demo_time: { label: 'Demo time' },
  academy_name: { label: 'Academy name' },
  academy_phone: { label: 'Academy phone' },
  custom: { label: 'Custom text' },
} as const satisfies Record<string, { label: string; off?: string }>;

export type VariableKey = keyof typeof VARIABLES;
export type AutomationEvent = 'PAYMENT_RECEIPT' | 'PACK_ACTIVATED' | 'FEE_DUE_REMINDER' | 'FEE_OVERDUE' | 'DEMO_BOOKED' | 'DEMO_RESCHEDULED';

/** One template value: a variable, or (for `custom`) the same text for everyone. */
export interface ParamSpec {
  source: string;
  text?: string | undefined;
}

export const CAMPAIGN_SOURCES: readonly VariableKey[] = ['parent_name', 'kid_name', 'program', 'batch', 'location', 'due_date', 'offer_name', 'offer_discount', 'offer_ends', 'offer_code', 'academy_name', 'academy_phone', 'custom'];

const DEMO_SOURCES: readonly VariableKey[] = ['parent_name', 'kid_name', 'program', 'location', 'demo_date', 'demo_time', 'academy_name', 'academy_phone', 'custom'];

/** What each automation knows about, so what its template can use. */
export const AUTOMATION_SOURCES: Record<AutomationEvent, readonly VariableKey[]> = {
  PAYMENT_RECEIPT: ['parent_name', 'kid_name', 'amount_paid', 'receipt_no', 'paid_for', 'start_date', 'period', 'paid_on', 'academy_name', 'academy_phone', 'custom'],
  PACK_ACTIVATED: ['parent_name', 'kid_name', 'program', 'batch', 'location', 'class_days', 'first_class', 'academy_name', 'academy_phone', 'custom'],
  FEE_DUE_REMINDER: ['parent_name', 'kid_name', 'program', 'due_date', 'academy_name', 'academy_phone', 'custom'],
  FEE_OVERDUE: ['parent_name', 'kid_name', 'program', 'due_date', 'days_overdue', 'academy_name', 'academy_phone', 'custom'],
  DEMO_BOOKED: DEMO_SOURCES,
  DEMO_RESCHEDULED: DEMO_SOURCES,
};

/** What is known for one message. Leave out what is not known: it counts as missing, never as empty text or 0. */
export interface VariableContext {
  parentName?: string | null | undefined;
  /** One entry per kid, class or place; repeats are shown once. */
  kidNames?: string[] | undefined;
  programs?: string[] | undefined;
  batches?: string[] | undefined;
  locations?: string[] | undefined;
  classDays?: { daysOfWeek: number[]; startTime: string } | undefined;
  /** Dates are YYYY-MM-DD. */
  firstClass?: string | undefined;
  payment?: { amountInr: number; receiptNo: string; paidFor: string | null; periodFrom: string; periodTo: string; paidOn: string } | undefined;
  /** One per kid; null = this kid has no known due date, so no date is right for the whole message. */
  dueDates?: (string | null)[] | undefined;
  /** The plan's start, on a payment receipt. */
  startDate?: string | undefined;
  daysOverdue?: number | undefined;
  offer?: { name: string; percent: boolean; value: number; endsOn: string | null; code: string | null } | undefined;
  demo?: { date: string; startTime: string } | undefined;
  academy?: { name?: string | undefined; phone?: string | undefined } | undefined;
}

export type VariableValues = Partial<Record<VariableKey, string>>;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const month = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1]!;
const shortDate = (iso: string) => `${Number(iso.slice(8, 10))} ${month(iso)}`;

/** "Arjun", "Arjun and Meera", "Arjun, Meera and Kavin". */
export function joinNames(names: string[]): string {
  const u = [...new Set(names)];
  return u.length <= 1 ? (u[0] ?? '') : `${u.slice(0, -1).join(', ')} and ${u[u.length - 1]}`;
}

/** "Jan 2027", "Jan–Mar 2027", "Dec 2026–Feb 2027". */
function period(from: string, to: string): string {
  const [a, b] = [from, to].map((d) => `${month(d)} ${d.slice(0, 4)}`) as [string, string];
  if (a === b) return a;
  return from.slice(0, 4) === to.slice(0, 4) ? `${month(from)}–${b}` : `${a}–${b}`;
}

function clock12(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h! + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h! < 12 ? 'AM' : 'PM'}`;
}

/** One line, at most 1,000 characters (Meta refuses new lines, tabs and long runs of spaces). '' = nothing to say: blank or only dashes. */
export function cleanValue(v: string | null | undefined): string {
  const s = (v ?? '').replace(/\s+/g, ' ').trim();
  return /^[-–—\s]*$/.test(s) ? '' : s.slice(0, 1000);
}

/** The text for every variable this context has data for. */
export function buildValues(c: VariableContext): VariableValues {
  const p = c.payment;
  const due = c.dueDates?.length && c.dueDates.every((d) => !!d) ? (c.dueDates as string[]) : null;
  const all: Record<Exclude<VariableKey, 'due_amount' | 'custom'>, string | null | undefined> = {
    parent_name: c.parentName,
    kid_name: joinNames(c.kidNames ?? []),
    program: joinNames(c.programs ?? []),
    batch: [...new Set(c.batches ?? [])].join(', '),
    location: [...new Set(c.locations ?? [])].join(', '),
    class_days: c.classDays?.daysOfWeek.length ? `${c.classDays.daysOfWeek.map(weekdayLabel).join(', ')} ${clock12(c.classDays.startTime)}` : null,
    first_class: c.firstClass && shortDate(c.firstClass),
    amount_paid: p?.amountInr.toLocaleString('en-IN'), // a real 0 (a free month) is a real value
    receipt_no: p?.receiptNo,
    start_date: c.startDate && `${shortDate(c.startDate)} ${c.startDate.slice(0, 4)}`,
    paid_for: p && (p.paidFor ?? 'Fees'),
    period: p && period(p.periodFrom, p.periodTo),
    paid_on: p && shortDate(p.paidOn),
    due_date: due && joinNames(due.map(shortDate)),
    days_overdue: c.daysOverdue?.toString(),
    offer_name: c.offer?.name,
    offer_discount: c.offer && (c.offer.percent ? `${c.offer.value}%` : `Rs ${c.offer.value.toLocaleString('en-IN')}`),
    offer_ends: c.offer?.endsOn && shortDate(c.offer.endsOn),
    offer_code: c.offer?.code,
    demo_date: c.demo && `${weekdayLabel(new Date(`${c.demo.date}T00:00:00Z`).getUTCDay() || 7)} ${shortDate(c.demo.date)}`,
    demo_time: c.demo && clock12(c.demo.startTime),
    academy_name: c.academy?.name,
    academy_phone: c.academy?.phone,
  };
  return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, cleanValue(v)]).filter(([, v]) => v));
}

export type Resolved = { ok: true; params: string[] } | { ok: false; missing: string[] };

const labelOf = (source: string) => (source in VARIABLES ? VARIABLES[source as VariableKey].label : source);

/** Why a variable is switched off, or null when it can be used. */
function offReason(source: string): string | null {
  const v = source in VARIABLES ? VARIABLES[source as VariableKey] : null;
  return v && 'off' in v ? v.off : null;
}

/** The template's values in order, or the names of those we have no data for. A message with a missing value is never sent. */
export function resolveParams(specs: ParamSpec[], values: VariableValues): Resolved {
  const params = specs.map((s) => (s.source === 'custom' ? cleanValue(s.text) : offReason(s.source) ? '' : (values[s.source as VariableKey] ?? '')));
  const missing = [...new Set(specs.filter((_, i) => !params[i]).map((s) => labelOf(s.source)))];
  return missing.length > 0 ? { ok: false, missing } : { ok: true, params };
}

/** What is wrong with a mapping the Admin wants to use, in plain words, or null. */
export function mappingProblem(specs: ParamSpec[], allowed: readonly VariableKey[]): string | null {
  for (const s of specs) {
    const off = offReason(s.source);
    if (off) return off;
    if (!(allowed as readonly string[]).includes(s.source)) return `"${labelOf(s.source)}" cannot be used in this message.`;
  }
  return specs.some((s) => s.source === 'custom' && !cleanValue(s.text)) ? 'Fill in the custom text.' : null;
}

/** Every value some campaign or automation can fill: what may be saved against a template. */
export const TEMPLATE_SOURCES: readonly VariableKey[] = [...new Set([...CAMPAIGN_SOURCES, ...Object.values(AUTOMATION_SOURCES).flat()])];

export const MISSING_DATA = 'MISSING_DATA';
export const missingText = (missing: string[]) => `Not sent: no ${missing.map((m) => m.toLowerCase()).join(', ')} for this parent.`;

/** The academy's own details, from the profile saved in Settings (JSON). */
export function academyFrom(profileJson: string | null): VariableContext['academy'] {
  if (!profileJson) return undefined;
  try {
    const p = JSON.parse(profileJson) as { name?: unknown; phone?: unknown };
    return { name: typeof p.name === 'string' ? p.name : undefined, phone: typeof p.phone === 'string' ? p.phone : undefined };
  } catch {
    return undefined;
  }
}
