import { NotFoundError } from '../../core/errors.js';
import type { Clock } from '../../core/context.js';
import type { Page } from '../../core/pagination.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import { normaliseIndianMobile } from '../../lib/phone.js';
import { CodedConflictError } from '../../core/errors.js';
import { ageInMonths } from './age.js';
import { loadBatchCalendar, type BatchCalendar } from './batch-calendar.js';
import { classDays, istHhmm, type ClassDay } from './class-days.js';
import { effectiveEnd } from './enrolment-rules.js';
import type { KidFlag, EnrolmentPhase } from './enrolment-phase.js';
import type { KidWithEnrolments, ConsentRecord, GuardianLink, EnrolmentWithContext } from './kid.types.js';
import { nowOf, toEnrolmentView, toKidRow, type EnrolmentView, type KidRow } from './kid.views.js';

export type KidQueryRepos = Pick<Repositories, 'kids' | 'enrolments' | 'batches' | 'classSessions' | 'holidays' | 'users'>;

export interface KidListQuery {
  search?: string | undefined;
  centerId?: string | undefined;
  programId?: string | undefined;
  phase?: EnrolmentPhase | undefined;
  flag?: KidFlag | undefined;
  page: number;
  limit: number;
}

export interface KidSummary {
  running: number;
  endingSoon: number;
  upcoming: number;
}

export interface KidDetail {
  id: string;
  code: string;
  firstName: string;
  lastName: string | null;
  dob: string;
  gender: string | null;
  ageMonths: number;
  specialNeeds: boolean;
  flags: KidFlag[];
  guardians: { id: string; fullName: string; phoneE164: string; email: string | null; relationship: string; isPrimary: boolean; whatsappOptIn: boolean; whatsappMarketingOptIn: boolean }[];
  consents: Pick<ConsentRecord, 'id' | 'purpose' | 'method' | 'policyVersion' | 'evidenceNote' | 'grantedAt' | 'withdrawnAt' | 'parentId'>[];
  enrolments: EnrolmentView[];
  /** The enquiry this kid was converted from, if any. */
  lead: { id: string; code: string } | null;
}

/** Reads for the Kids page. Derived fields (phase, sessions left, flags) are computed here, never stored (K-40 … K-43). */
export class KidQueryService {
  constructor(private readonly deps: { uow: UnitOfWork<KidQueryRepos>; clock: Clock }) {}

  async list(query: KidListQuery): Promise<Page<KidRow>> {
    const repos = this.deps.uow.repos;
    const now = nowOf(this.deps.clock.now());
    const all = await this.rowsFor(query, now);
    const filtered = all.filter(({ row }) => (!query.phase || row.current?.phase === query.phase) && (!query.flag || row.flags.includes(query.flag)));
    // Ending-soon kids first (they need a call), then by name.
    filtered.sort((a, b) => Number(b.row.flags.includes('endingSoon')) - Number(a.row.flags.includes('endingSoon')) || a.row.firstName.localeCompare(b.row.firstName));
    const start = (query.page - 1) * query.limit;
    const shown = filtered.slice(start, start + query.limit);
    // "Sessions left" walks the batch calendar day by day: only the kids on this page pay for it.
    const calendars = await this.calendarsFor(repos, shown.flatMap(({ kid }) => kid.enrolments));
    const items = shown.map(({ kid }) => toKidRow(kid.child, kid.primaryGuardian, kid.enrolments, now, calendars));
    return { items, total: filtered.length, page: query.page, limit: query.limit };
  }

  /** Distinct kids: running, ending in 14 days, starting soon (same filters as the list except phase and flag). */
  async summary(query: Pick<KidListQuery, 'search' | 'centerId' | 'programId'>): Promise<KidSummary> {
    const rows = (await this.rowsFor(query, nowOf(this.deps.clock.now()))).map(({ row }) => row);
    return {
      running: rows.filter((r) => r.current?.phase === 'RUNNING').length,
      endingSoon: rows.filter((r) => r.flags.includes('endingSoon')).length,
      upcoming: rows.filter((r) => r.current?.phase === 'UPCOMING').length,
    };
  }

  async detail(id: string): Promise<KidDetail> {
    const repos = this.deps.uow.repos;
    const child = await repos.kids.findChild(id);
    if (!child) throw new NotFoundError('Kid', id);
    const now = nowOf(this.deps.clock.now());
    const [guardians, consents, enrolments, lead] = await Promise.all([repos.kids.guardiansOf(id), repos.kids.consentsOf(id), repos.enrolments.forChild(id), repos.kids.originLead(id)]);
    const calendars = await this.calendarsFor(repos, enrolments);
    const row = toKidRow(child, guardians.find((g: GuardianLink) => g.isPrimary)?.parent ?? null, enrolments, now, calendars);
    return {
      id: child.id, code: child.code, firstName: child.firstName, lastName: child.lastName, dob: child.dob, gender: child.gender,
      ageMonths: ageInMonths(child.dob, now.today), specialNeeds: child.specialNeeds, flags: row.flags,
      guardians: guardians.map((g) => ({ id: g.parent.id, fullName: g.parent.fullName, phoneE164: g.parent.phoneE164, email: g.parent.email, relationship: g.parent.relationship, isPrimary: g.isPrimary, whatsappOptIn: g.parent.whatsappOptIn, whatsappMarketingOptIn: g.parent.whatsappMarketingOptIn })),
      consents: consents.map(({ id: cid, purpose, method, policyVersion, evidenceNote, grantedAt, withdrawnAt, parentId }) => ({ id: cid, purpose, method, policyVersion, evidenceNote, grantedAt, withdrawnAt, parentId })),
      enrolments: await Promise.all(enrolments.map(async (e) => {
        const view = toEnrolmentView(e, now, calendars.get(e.batchId));
        return view.phase === 'PENDING' ? { ...view, paid: await repos.enrolments.hasPaymentFor(e.id) } : view;
      })),
      lead,
    };
  }

  /** Every class of one enrolment, first to last, with attendance, holidays and compensation classes. */
  async classes(enrolmentId: string): Promise<(ClassDay & { coaches: string[]; place: string | null })[]> {
    const repos = this.deps.uow.repos;
    const e = await repos.enrolments.findById(enrolmentId);
    if (!e) throw new NotFoundError('Enrolment', enrolmentId);
    const [batch, records] = await Promise.all([repos.batches.findById(e.batchId), repos.enrolments.classRecords(enrolmentId)]);
    if (!batch) throw new NotFoundError('Batch', e.batchId);
    const calendar = await loadBatchCalendar(repos, batch);
    const own = classDays(calendar, { from: e.firstSessionDate, to: effectiveEnd(e), total: e.sessionsTotal, startTime: e.batch.startTime }, records.marks, nowOf(this.deps.clock.now()));
    const compensation = records.compensations.map((c) => ({
      date: c.date, startTime: istHhmm(c.startAt), endTime: istHhmm(c.endAt), status: 'COMPENSATION' as const, number: null, sessionId: c.sessionId, place: `${c.batchName}, ${c.centerName}`,
    }));
    // A moved class keeps its number; it shows the date, place and mark of the class attended instead.
    const here = own.map((d) => {
      const m = records.moved.find((x) => x.fromSessionId === d.sessionId);
      if (!m) return { ...d, place: null as string | null };
      const mark = records.marks.find((x) => x.sessionId === m.sessionId)?.status;
      const over = m.endAt.getTime() <= this.deps.clock.now().getTime();
      return { ...d, date: m.date, startTime: istHhmm(m.startAt), endTime: istHhmm(m.endAt), sessionId: m.sessionId, status: mark ?? (over ? ('NOT_MARKED' as const) : ('SCHEDULED' as const)), place: `${m.batchName}, ${m.centerName}` };
    });
    const all = [...here, ...compensation].sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
    const coaches = await repos.enrolments.coachesOn(all.flatMap((d) => (d.sessionId ? [d.sessionId] : [])));
    return all.map((d) => ({ ...d, coaches: (d.sessionId && coaches.get(d.sessionId)) || [] }));
  }

  /** Before enrolling: does this phone already belong to a parent (K-04) or to staff (K-05)? */
  async lookupParent(phone: string): Promise<{ found: false } | { found: true; parentId: string; fullName: string; relationship: string; kids: { id: string; code: string; firstName: string }[] }> {
    const repos = this.deps.uow.repos;
    const phoneE164 = normaliseIndianMobile(phone);
    if (!phoneE164) return { found: false };
    const parent = await repos.kids.findParentByPhone(phoneE164);
    if (parent) return { found: true, parentId: parent.id, fullName: parent.fullName, relationship: parent.relationship, kids: await repos.kids.kidsOfParent(parent.id) };
    if (await repos.users.findByPhone(phoneE164)) throw new CodedConflictError('PHONE_BELONGS_TO_STAFF', 'This mobile number already belongs to a staff account. Use a different parent number.');
    return { found: false };
  }

  // ─── internals ────────────────────────────────────────────────────

  /** Every matching kid with phase and flags; no batch calendars, so `sessionsLeft` is not filled in here. */
  private async rowsFor(query: Pick<KidListQuery, 'search' | 'centerId' | 'programId'>, now: ReturnType<typeof nowOf>): Promise<{ kid: KidWithEnrolments; row: KidRow }[]> {
    const kids: KidWithEnrolments[] = await this.deps.uow.repos.kids.listWithEnrolments(query);
    const none = new Map<string, BatchCalendar>();
    return kids.map((kid) => ({ kid, row: toKidRow(kid.child, kid.primaryGuardian, kid.enrolments, now, none) }));
  }

  /** One calendar per batch, however many kids are in it. */
  private async calendarsFor(repos: KidQueryRepos, enrolments: EnrolmentWithContext[]): Promise<Map<string, BatchCalendar>> {
    const byBatch = new Map<string, EnrolmentWithContext['batch']>();
    for (const e of enrolments) byBatch.set(e.batchId, e.batch);
    const entries = await Promise.all([...byBatch.values()].map(async (b) => [b.id, await loadBatchCalendar(repos, b)] as const));
    return new Map(entries);
  }
}
