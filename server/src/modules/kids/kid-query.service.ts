import { NotFoundError } from '../../core/errors.js';
import type { Clock } from '../../core/context.js';
import type { Page } from '../../core/pagination.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import { normaliseIndianMobile } from '../../lib/phone.js';
import { CodedConflictError } from '../../core/errors.js';
import { ageInMonths } from './age.js';
import { loadBatchCalendar, type BatchCalendar } from './batch-calendar.js';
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
  guardians: { id: string; fullName: string; phoneE164: string; email: string | null; relationship: string; isPrimary: boolean; whatsappOptIn: boolean }[];
  consents: Pick<ConsentRecord, 'id' | 'purpose' | 'method' | 'policyVersion' | 'evidenceNote' | 'grantedAt' | 'withdrawnAt' | 'parentId'>[];
  enrolments: EnrolmentView[];
  /** The enquiry this kid was converted from, if any. */
  lead: { id: string; code: string } | null;
}

/** Reads for the Kids page. Derived fields (phase, sessions left, flags) are computed here, never stored (K-40 … K-43). */
export class KidQueryService {
  constructor(private readonly deps: { uow: UnitOfWork<KidQueryRepos>; clock: Clock }) {}

  async list(query: KidListQuery): Promise<Page<KidRow>> {
    const rows = await this.rowsFor(query);
    const filtered = rows.filter((r) => (!query.phase || r.current?.phase === query.phase) && (!query.flag || r.flags.includes(query.flag)));
    // Ending-soon kids first (they need a call), then by name.
    filtered.sort((a, b) => Number(b.flags.includes('endingSoon')) - Number(a.flags.includes('endingSoon')) || a.firstName.localeCompare(b.firstName));
    const start = (query.page - 1) * query.limit;
    return { items: filtered.slice(start, start + query.limit), total: filtered.length, page: query.page, limit: query.limit };
  }

  /** Distinct kids: running, ending in 14 days, starting soon (same filters as the list except phase and flag). */
  async summary(query: Pick<KidListQuery, 'search' | 'centerId' | 'programId'>): Promise<KidSummary> {
    const rows = await this.rowsFor(query);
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
      guardians: guardians.map((g) => ({ id: g.parent.id, fullName: g.parent.fullName, phoneE164: g.parent.phoneE164, email: g.parent.email, relationship: g.parent.relationship, isPrimary: g.isPrimary, whatsappOptIn: g.parent.whatsappOptIn })),
      consents: consents.map(({ id: cid, purpose, method, policyVersion, evidenceNote, grantedAt, withdrawnAt, parentId }) => ({ id: cid, purpose, method, policyVersion, evidenceNote, grantedAt, withdrawnAt, parentId })),
      enrolments: enrolments.map((e) => toEnrolmentView(e, now, calendars.get(e.batchId))),
      lead,
    };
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

  private async rowsFor(query: Pick<KidListQuery, 'search' | 'centerId' | 'programId'>): Promise<KidRow[]> {
    const repos = this.deps.uow.repos;
    const kids: KidWithEnrolments[] = await repos.kids.listWithEnrolments(query);
    const now = nowOf(this.deps.clock.now());
    const calendars = await this.calendarsFor(repos, kids.flatMap((k) => k.enrolments));
    return kids.map((k) => toKidRow(k.child, k.primaryGuardian, k.enrolments, now, calendars));
  }

  /** One calendar per batch, however many kids are in it. */
  private async calendarsFor(repos: KidQueryRepos, enrolments: EnrolmentWithContext[]): Promise<Map<string, BatchCalendar>> {
    const byBatch = new Map<string, EnrolmentWithContext['batch']>();
    for (const e of enrolments) byBatch.set(e.batchId, e.batch);
    const entries = await Promise.all([...byBatch.values()].map(async (b) => [b.id, await loadBatchCalendar(repos, b)] as const));
    return new Map(entries);
  }
}
