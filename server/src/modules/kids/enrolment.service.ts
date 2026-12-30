import type { IdempotencyRequest } from '../../db/idempotency.js';
import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, CodedConflictError, NotFoundError, ValidationError } from '../../core/errors.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import type { Repositories } from '../../db/unit-of-work.js';
import type { FieldCipher } from '../../lib/field-crypto.js';
import { addDays, todayIst } from '../../lib/time-ist.js';
import { auditFrom } from '../audit/audit.repository.js';
import type { EnrolmentCalendarListener } from '../scheduling/enrolment-listener.js';
import { planClasses } from '../plans/plan-classes.js';
import { ageInMonths, inAgeBand, validDob } from './age.js';
import { countedDatesFrom, loadBatchCalendar } from './batch-calendar.js';
import { firstOpenDay } from './enrolment-calendar.js';
import { nowOf } from './kid.views.js';
import {
  defaultRenewalStart, kidConflict, normaliseGuardians, seatsLeft, startDateInRange,
  type GuardianInput, type KidEnrolmentView,
} from './enrolment-rules.js';
import { isOpenStage } from '../leads/lead-rules.js';
import { resolveParent } from './parent-resolver.js';
import { formatKidCode, kidSequenceName, kidYear } from './kid-code.js';
import type { Gender, ParentRecord } from './kid.types.js';

/** 42 -> "3 years 6 months", 12 -> "1 year". */
export function ageText(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  const years = y === 1 ? '1 year' : `${y} years`;
  return m === 0 ? years : y === 0 ? `${m} months` : `${years} ${m} month${m === 1 ? '' : 's'}`;
}

export type EnrolRepos = Pick<Repositories, 'locks' | 'leads' | 'demos' | 'kids' | 'enrolments' | 'batches' | 'classSessions' | 'holidays' | 'centers' | 'programs' | 'plans' | 'users' | 'sessions' | 'audit' | 'events'>;
type CalendarListenerRepos = Pick<Repositories, 'enrolments' | 'batches' | 'classSessions' | 'holidays' | 'audit'>;

/** Paper consent forms are the only method until the parent portal exists; the form version is fixed. */
export const PAPER_POLICY_VERSION = 'paper-v1';

export interface PlanProblem {
  code: string;
  message: string;
  details?: unknown;
}

export interface EnrolmentPlan {
  firstSessionDate: string | null;
  endDate: string | null;
  sessionsTotal: number;
  ageMonths: number;
  ageBand: { min: number; max: number };
  outsideAgeBand: boolean;
  seatsLeft: number | null;
  problems: PlanProblem[];
  programId: string;
  planId: string | null;
  programFamily: string;
}

interface PlanInput {
  batchId: string;
  startDate: string;
  planId?: string | undefined;
  sessionsTotal?: number | undefined;
  dob: string;
  childId?: string | undefined;
}

export interface EnrolNewKidInput {
  child: { firstName: string; lastName?: string | null; dob: string; gender?: Gender | null; specialNeeds: boolean; specialNeedsNotes?: string | null; medicalNotes?: string | null };
  guardians: GuardianInput[];
  /** Enrolling a lead: it is marked Converted in the same transaction (L-12). */
  leadId?: string | undefined;
  consent: { dataProcessing: boolean; photoVideo: boolean; whatsapp: boolean; whatsappMarketing?: boolean | undefined; evidenceNote?: string | null };
  enrolment: { batchId: string; startDate: string; planId?: string | undefined; sessionsTotal?: number | undefined; ageBandOverrideReason?: string | null; paymentNote?: string | null; pending?: boolean | undefined };
}

export interface AddEnrolmentInput {
  batchId: string;
  startDate?: string | undefined;
  planId?: string | undefined;
  sessionsTotal?: number | undefined;
  renewalOfId?: string | undefined;
  renewalVersion?: number | undefined;
  ageBandOverrideReason?: string | null;
  paymentNote?: string | null;
  /** The term waits for its payment and is activated afterwards. */
  pending?: boolean | undefined;
}

const BLOCKING = new Set(['BATCH_NOT_OPEN', 'START_DATE_OUT_OF_RANGE', 'BATCH_ENDS_TOO_SOON', 'BATCH_FULL', 'ALREADY_ENROLLED', 'TIME_CLASH', 'PLAN_NOT_OFFERED']);

/** Enrol, renew and withdraw (plan 03: K-20 … K-33, K-50, K-62). */
export class EnrolmentService implements EnrolmentCalendarListener {
  constructor(private readonly deps: { uow: UnitOfWork<EnrolRepos>; cipher: FieldCipher; clock: Clock }) {}

  /** Never writes: what would happen if this kid joined this batch (§6 preview). */
  async preview(input: PlanInput): Promise<EnrolmentPlan> {
    const repos = this.deps.uow.repos;
    const dob = input.childId ? (await this.requireChild(repos, input.childId)).dob : input.dob;
    return this.plan(repos, { ...input, dob });
  }

  enrolNewKid(actor: ActorContext, input: EnrolNewKidInput, idempotency?: IdempotencyRequest): Promise<{ childId: string; enrolmentId: string }> {
    const now = this.deps.clock.now();
    const today = todayIst(now);
    if (!validDob(input.child.dob, today)) throw new ValidationError('Please fix the highlighted fields', [{ path: 'child/dob', message: 'Enter a date of birth in the past, for a kid under 15' }]);
    const guardians = normaliseGuardians(input.guardians); // K-03, K-07

    return this.deps.uow.run(async (repos) => {
      const lead = input.leadId ? await this.requireConvertibleLead(repos, input.leadId) : null; // L-12
      await repos.locks.batch(input.enrolment.batchId); // CC-01: seat count and insert happen under the batch lock
      const plan = await this.plan(repos, { ...input.enrolment, dob: input.child.dob });
      this.assertAllowed(plan, input.enrolment.ageBandOverrideReason);

      const parents: { parent: ParentRecord; isNew: boolean; isPrimary: boolean }[] = [];
      for (const g of guardians) parents.push({ ...(await resolveParent(repos, actor, g, { utility: input.consent.whatsapp && g.isPrimary, marketing: !!input.consent.whatsappMarketing && g.isPrimary })), isPrimary: g.isPrimary });
      const primary = parents.find((p) => p.isPrimary)!.parent;

      const year = kidYear(now);
      const code = formatKidCode(year, await repos.kids.nextSequence(kidSequenceName(year))); // K-01
      const { child: c } = input;
      const child = await repos.kids.createChild(
        {
          code, firstName: c.firstName.trim(), lastName: c.lastName?.trim() || null, dob: c.dob, gender: c.gender ?? null, specialNeeds: c.specialNeeds,
          specialNeedsNotesEnc: c.specialNeedsNotes?.trim() ? this.deps.cipher.encrypt(c.specialNeedsNotes.trim()) : null,
          medicalNotesEnc: c.medicalNotes?.trim() ? this.deps.cipher.encrypt(c.medicalNotes.trim()) : null,
        },
        actor.userId,
      );
      for (const p of parents) await repos.kids.link(p.parent.id, child.id, p.isPrimary);

      const purposes = [
        ['DATA_PROCESSING', input.consent.dataProcessing], ['PHOTO_VIDEO_CAPTURE', input.consent.photoVideo], ['WHATSAPP_UTILITY', input.consent.whatsapp], ['WHATSAPP_MARKETING', !!input.consent.whatsappMarketing],
      ] as const;
      for (const [purpose, granted] of purposes) {
        if (granted) await repos.kids.addConsent({ childId: child.id, parentId: primary.id, purpose, policyVersion: PAPER_POLICY_VERSION, method: 'PAPER', evidenceNote: input.consent.evidenceNote?.trim() || null }, actor.userId); // K-10, K-11
      }

      const enrolment = await repos.enrolments.create(
        { leadId: lead?.id ?? null, childId: child.id, batchId: input.enrolment.batchId, programId: plan.programId, planId: plan.planId, renewalOfId: null, termNo: 1, paymentNote: input.enrolment.paymentNote?.trim() || null, startDate: input.enrolment.startDate, firstSessionDate: plan.firstSessionDate!, endDate: plan.endDate!, sessionsTotal: plan.sessionsTotal, ageBandOverrideReason: plan.outsideAgeBand ? input.enrolment.ageBandOverrideReason!.trim() : null, status: input.enrolment.pending ? 'PENDING' : 'ACTIVE' },
        actor.userId,
      );
      await repos.audit.append(auditFrom(actor, { action: 'child.create', entityType: 'child', entityId: child.id, after: { code, guardianCount: parents.length } }));
      await repos.audit.append(auditFrom(actor, { action: 'enrolment.create', entityType: 'enrolment', entityId: enrolment.id, after: this.auditShape(enrolment, plan), reason: plan.outsideAgeBand ? input.enrolment.ageBandOverrideReason!.trim() : null }));
      if (!input.enrolment.pending) await repos.events.append('ENROLMENT_ACTIVATED', { enrolmentId: enrolment.id, childId: child.id, parentIds: parents.map((p) => p.parent.id), isNewParent: parents.some((p) => p.isNew) }); // K-29; a pending pack is announced when activated
      if (lead) {
        await repos.leads.applyStage(lead.id, { stage: 'CONVERTED', lastResponseAt: now, priorityFlag: false });
        await repos.leads.addActivity({ leadId: lead.id, type: 'STAGE_CHANGE', body: `Enrolled as ${code}.`, countsAsResponse: true, actorUserId: actor.userId });
        await repos.audit.append(auditFrom(actor, { action: 'lead.convert', entityType: 'lead', entityId: lead.id, before: { stage: lead.stage }, after: { stage: 'CONVERTED', childId: child.id, enrolmentId: enrolment.id } }));
        await repos.events.append('LEAD_CONVERTED', { leadId: lead.id, childId: child.id, enrolmentId: enrolment.id });
      }
      return { childId: child.id, enrolmentId: enrolment.id };
    }, idempotency);
  }

  /** L-12: only an open lead without a booked demo can be enrolled; a lead converts once. */
  private async requireConvertibleLead(repos: EnrolRepos, leadId: string) {
    const lead = await repos.leads.findById(leadId);
    if (!lead) throw new NotFoundError('Lead', leadId);
    if (lead.stage === 'CONVERTED') throw new CodedConflictError('LEAD_ALREADY_CONVERTED', 'This lead is already enrolled.');
    if (!isOpenStage(lead.stage)) throw new BusinessRuleError('LEAD_NOT_OPEN', 'Reopen this lead before enrolling it.');
    if (await repos.demos.findLiveForLead(leadId)) throw new BusinessRuleError('LEAD_HAS_LIVE_DEMO', 'This lead has a booked demo. Mark the demo as attended or cancel it first.');
    return lead;
  }

  /** Renew a term (K-28) or add another program for a kid who is already known. */
  addEnrolment(actor: ActorContext, childId: string, input: AddEnrolmentInput): Promise<{ enrolmentId: string }> {
    return this.deps.uow.run(async (repos) => {
      await repos.locks.child(childId); // CC-01: one enrolment change per kid at a time (K-25, K-26)
      await repos.locks.batch(input.batchId); // CC-01: seat count and insert happen under the batch lock
      const child = await this.requireChild(repos, childId);
      let previous = null;
      if (input.renewalOfId) {
        previous = await repos.enrolments.findById(input.renewalOfId);
        if (!previous || previous.childId !== childId) throw new NotFoundError('Enrolment', input.renewalOfId);
        if (previous.status === 'WITHDRAWN') throw new BusinessRuleError('CANNOT_RENEW_WITHDRAWN', 'A withdrawn enrolment cannot be renewed. Enrol the kid again instead.');
        if (previous.status === 'PENDING') throw new BusinessRuleError('CANNOT_RENEW_PENDING', 'This plan is still waiting for its payment. Activate it first.');
        if (previous.renewedById) throw new CodedConflictError('ALREADY_RENEWED', 'This term has already been renewed.');
        if (input.renewalVersion !== undefined && previous.version !== input.renewalVersion) throw new CodedConflictError('STALE', 'This enrolment changed while you were looking at it. Reload and try again.'); // K-62
      }
      const today = todayIst(this.deps.clock.now());
      const next = previous ? defaultRenewalStart(previous.classesEnd) : today;
      const startDate = input.startDate ?? (next > today ? next : today);
      const plan = await this.plan(repos, { batchId: input.batchId, startDate, planId: input.planId, sessionsTotal: input.sessionsTotal, dob: child.dob, childId });
      this.assertAllowed(plan, input.ageBandOverrideReason);

      const isRenewal = previous !== null && previous.program.family === plan.programFamily; // K-28: another family is a new program
      const termNo = isRenewal ? previous!.termNo + 1 : 1;
      const enrolment = await repos.enrolments.create(
        { childId, batchId: input.batchId, programId: plan.programId, planId: plan.planId, renewalOfId: isRenewal ? previous!.id : null, termNo, paymentNote: input.paymentNote?.trim() || null, startDate, firstSessionDate: plan.firstSessionDate!, endDate: plan.endDate!, sessionsTotal: plan.sessionsTotal, ageBandOverrideReason: plan.outsideAgeBand ? input.ageBandOverrideReason!.trim() : null, status: input.pending ? 'PENDING' : 'ACTIVE' },
        actor.userId,
      );
      await repos.audit.append(auditFrom(actor, { action: isRenewal ? 'enrolment.renew' : 'enrolment.create', entityType: 'enrolment', entityId: enrolment.id, after: this.auditShape(enrolment, plan), reason: plan.outsideAgeBand ? input.ageBandOverrideReason!.trim() : null }));
      const parentIds = (await repos.kids.guardiansOf(childId)).map((g) => g.parent.id);
      if (!input.pending) await repos.events.append(isRenewal ? 'ENROLMENT_RENEWED' : 'ENROLMENT_ACTIVATED', { enrolmentId: enrolment.id, childId, parentIds, isNewParent: false });
      return { enrolmentId: enrolment.id };
    });
  }

  /**
   * Activates a pending pack once the parent has paid: the kid joins the class lists. The sessions are counted
   * from the start date, or from today when that has passed, so the kid still gets every session paid for.
   */
  activate(actor: ActorContext, enrolmentId: string): Promise<{ childId: string }> {
    return this.deps.uow.run(async (repos) => {
      const e = await repos.enrolments.findById(enrolmentId);
      if (!e) throw new NotFoundError('Enrolment', enrolmentId);
      if (e.status !== 'PENDING') throw new CodedConflictError('NOT_PENDING', e.status === 'ACTIVE' ? 'This pack is already active.' : 'This pack was withdrawn.');
      if (!(await repos.enrolments.hasPaymentFor(enrolmentId))) {
        throw new BusinessRuleError('PAYMENT_REQUIRED', 'Record the payment for this kid first, then activate the pack.');
      }
      await repos.locks.batch(e.batchId);
      const batch = await repos.batches.findById(e.batchId);
      if (!batch) throw new NotFoundError('Batch', e.batchId);
      const today = todayIst(this.deps.clock.now());
      // A renewal starts after the earlier term, also when holidays moved that term's end.
      const previous = e.renewalOfId ? await repos.enrolments.findById(e.renewalOfId) : null;
      const free = previous && previous.status !== 'WITHDRAWN' ? addDays(previous.classesEnd, 1) : today;
      const from = firstOpenDay([e.startDate, today, free].sort().at(-1)!, today, nowOf(this.deps.clock.now()).hhmm, batch.endTime);
      const dates = countedDatesFrom(await loadBatchCalendar(repos, batch), from, e.sessionsTotal);
      if (dates.length < e.sessionsTotal) {
        throw new BusinessRuleError('BATCH_TOO_SHORT', 'This batch does not have enough classes left for the pack. Extend the batch or withdraw this pack and enrol in another batch.');
      }
      const firstSessionDate = dates[0]!;
      const endDate = dates[e.sessionsTotal - 1]!;
      if (!(await repos.enrolments.activate(enrolmentId, { firstSessionDate, endDate, activatedBy: actor.userId }))) {
        throw new CodedConflictError('STALE', 'This pack changed while you were looking at it. Reload and try again.');
      }
      await repos.audit.append(auditFrom(actor, { action: 'enrolment.activate', entityType: 'enrolment', entityId: enrolmentId, before: { status: 'PENDING', firstSessionDate: e.firstSessionDate, endDate: e.endDate }, after: { status: 'ACTIVE', firstSessionDate, endDate } }));
      const parentIds = (await repos.kids.guardiansOf(e.childId)).map((g) => g.parent.id);
      await repos.events.append(e.renewalOfId ? 'ENROLMENT_RENEWED' : 'ENROLMENT_ACTIVATED', { enrolmentId, childId: e.childId, parentIds, isNewParent: false });
      return { childId: e.childId };
    });
  }

  /** K-50 / K-51 */
  withdraw(actor: ActorContext, enrolmentId: string, input: { reason: string; effectiveDate: string; version: number }): Promise<{ childId: string }> {
    return this.deps.uow.run(async (repos) => {
      const e = await repos.enrolments.findById(enrolmentId);
      if (!e) throw new NotFoundError('Enrolment', enrolmentId);
      if (e.status === 'WITHDRAWN') throw new CodedConflictError('ALREADY_WITHDRAWN', 'This enrolment is already withdrawn.');
      const today = todayIst(this.deps.clock.now());
      if (input.effectiveDate < addDays(today, -7) || input.effectiveDate > e.endDate) {
        throw new BusinessRuleError('WITHDRAW_DATE_OUT_OF_RANGE', `Choose a withdrawal date between ${addDays(today, -7)} and ${e.endDate}.`);
      }
      if (!(await repos.enrolments.withdraw(enrolmentId, { withdrawnOn: input.effectiveDate, reason: input.reason, version: input.version }))) {
        throw new CodedConflictError('STALE', 'This enrolment changed while you were looking at it. Reload and try again.');
      }
      const cancelledClasses = await repos.enrolments.closeCompensation(enrolmentId, { from: input.effectiveDate, now: this.deps.clock.now(), reason: 'Plan withdrawn' });
      await repos.audit.append(auditFrom(actor, { action: 'enrolment.withdraw', entityType: 'enrolment', entityId: enrolmentId, before: { status: e.status, endDate: e.endDate }, after: { status: 'WITHDRAWN', withdrawnOn: input.effectiveDate, cancelledClasses }, reason: input.reason }));
      const parentIds = (await repos.kids.guardiansOf(e.childId)).map((g) => g.parent.id);
      await repos.events.append('ENROLMENT_WITHDRAWN', { enrolmentId, childId: e.childId, parentIds, effectiveDate: input.effectiveDate });
      return { childId: e.childId };
    });
  }

  // ─── Module 1 hooks (K-33, K-34) ──────────────────────────────────

  async scopeCalendarChanged(txRepos: unknown, actor: ActorContext, scope: { batchId?: string | null; centerId?: string | null }): Promise<void> {
    const repos = txRepos as CalendarListenerRepos;
    if (scope.batchId) return this.batchCalendarChanged(txRepos, actor, scope.batchId);
    for (const batch of await repos.batches.listActive()) {
      if (!scope.centerId || batch.centerId === scope.centerId) await this.batchCalendarChanged(txRepos, actor, batch.id);
    }
  }

  async batchCalendarChanged(txRepos: unknown, actor: ActorContext, batchId: string): Promise<void> {
    const repos = txRepos as CalendarListenerRepos; // the container passes the transaction's repositories
    const batch = await repos.batches.findById(batchId);
    if (!batch) return;
    const today = todayIst(this.deps.clock.now());
    const open = await repos.enrolments.openForBatch(batchId, today);
    if (open.length === 0) return;
    const calendar = await loadBatchCalendar(repos, batch);
    const changes: { id: string; first: string; end: string }[] = [];
    let broken = 0;
    const newEnd = new Map<string, string>(); // earlier terms come first (ordered by start date)
    for (const e of open) {
      const started = e.firstSessionDate <= today;
      const previousEnd = e.renewalOfId && !started ? newEnd.get(e.renewalOfId) : undefined;
      const waitingFrom = previousEnd && previousEnd >= e.startDate ? addDays(previousEnd, 1) : e.startDate;
      // Not started yet: recounting must not bring back a day that has passed, or today's class once it is over.
      const from = started ? e.firstSessionDate : firstOpenDay(waitingFrom > today ? waitingFrom : today, today, nowOf(this.deps.clock.now()).hhmm, batch.endTime);
      const dates = countedDatesFrom(calendar, from, e.sessionsTotal);
      if (dates.length < e.sessionsTotal) {
        broken++;
        continue;
      }
      const first = dates[0]!;
      const end = dates[e.sessionsTotal - 1]!;
      newEnd.set(e.id, end);
      if (first !== e.firstSessionDate || end !== e.endDate) changes.push({ id: e.id, first, end });
    }
    if (broken > 0) {
      throw new BusinessRuleError('ENROLMENTS_WOULD_BREAK', `${broken} enrolled ${broken === 1 ? 'kid' : 'kids'} would not get all their sessions in this batch. Extend the batch or move them first.`, { count: broken });
    }
    for (const c of changes) await repos.enrolments.updateDates(c.id, { firstSessionDate: c.first, baseEndDate: c.end, endDate: c.end });
    if (changes.length > 0) {
      await repos.audit.append(auditFrom(actor, { action: 'enrolment.end_date_recalculated', entityType: 'batch', entityId: batchId, after: { count: changes.length } }));
    }
  }

  async assertBatchCanClose(txRepos: unknown, batchId: string): Promise<void> {
    const repos = txRepos as CalendarListenerRepos;
    const open = await repos.enrolments.openForBatch(batchId, todayIst(this.deps.clock.now()));
    if (open.length > 0) {
      throw new BusinessRuleError('HAS_ACTIVE_ENROLMENTS', `${open.length} ${open.length === 1 ? 'kid is' : 'kids are'} still enrolled in this batch. Let their terms finish or withdraw them first.`, { count: open.length });
    }
  }

  // ─── internals ────────────────────────────────────────────────────

  private async requireChild(repos: Pick<EnrolRepos, 'kids'>, id: string) {
    const child = await repos.kids.findChild(id);
    if (!child) throw new NotFoundError('Kid', id);
    return child;
  }

  /** K-20 … K-27: everything that decides whether, when and for how long a kid can join a batch. */
  private async plan(repos: EnrolRepos, input: PlanInput): Promise<EnrolmentPlan> {
    const batch = await repos.batches.findById(input.batchId);
    if (!batch) throw new NotFoundError('Batch', input.batchId);
    const [program, center] = await Promise.all([repos.programs.findById(batch.programId), repos.centers.findById(batch.centerId)]);
    if (!program || !center) throw new NotFoundError('Batch', input.batchId);

    const problems: PlanProblem[] = [];
    const today = todayIst(this.deps.clock.now());
    if (batch.status !== 'ACTIVE' || center.status !== 'ACTIVE' || program.status !== 'ACTIVE') {
      problems.push({ code: 'BATCH_NOT_OPEN', message: 'This batch is not open for new enrolments.' }); // K-20
    }
    if (!startDateInRange(input.startDate, today)) {
      problems.push({ code: 'START_DATE_OUT_OF_RANGE', message: `Choose a start date between ${addDays(today, -30)} and ${addDays(today, 90)}.` }); // K-21
    }
    const membership = input.planId ? await repos.plans.findById(input.planId) : null;
    if (input.planId && !membership) throw new NotFoundError('Plan', input.planId);
    if (membership && (membership.status !== 'ACTIVE' || (program.planIds.length > 0 && !program.planIds.includes(membership.id)))) {
      problems.push({ code: 'PLAN_NOT_OFFERED', message: `${membership.name} is not offered for ${program.name}. Pick another plan.` });
    }
    // K-27: the plan's paid weeks (its extra weeks are only for compensation) times the program's classes per week; without a plan the batch's term length, else the program's
    const planSessions = membership ? planClasses(membership, program.sessionsPerWeek).classes : null;
    const sessionsTotal = input.sessionsTotal ?? planSessions ?? batch.sessionsPerTerm ?? program.defaultSessionsTotal;
    if (!Number.isInteger(sessionsTotal) || sessionsTotal < 1 || sessionsTotal > 200) {
      throw new ValidationError('Please fix the highlighted fields', [{ path: 'enrolment/sessionsTotal', message: 'Enter between 1 and 200 sessions' }]);
    }

    const calendar = await loadBatchCalendar(repos, batch);
    const from = firstOpenDay(input.startDate, today, nowOf(this.deps.clock.now()).hhmm, batch.endTime);
    const dates = countedDatesFrom(calendar, from, sessionsTotal); // K-22, K-30..K-32
    const firstSessionDate = dates[0] ?? null;
    const endDate = dates.length === sessionsTotal ? dates[sessionsTotal - 1]! : null;
    if (!endDate) problems.push({ code: 'BATCH_ENDS_TOO_SOON', message: 'This batch ends before the kid could finish all sessions. Pick fewer sessions or another batch.' });

    const ageMonths = ageInMonths(input.dob, firstSessionDate ?? input.startDate);
    const outsideAgeBand = !inAgeBand(ageMonths, program);
    if (outsideAgeBand) {
      problems.push({ code: 'OUTSIDE_AGE_BAND', message: `The kid is ${ageText(ageMonths)} old, but ${program.name} is for ${ageText(program.minAgeMonths)} to ${ageText(program.maxAgeMonths)}. Check the date of birth or pick a batch of another program.`, details: { ageMonths, minAgeMonths: program.minAgeMonths, maxAgeMonths: program.maxAgeMonths } }); // K-23
    }

    let seats: number | null = null;
    if (firstSessionDate && endDate) {
      const range = { from: firstSessionDate, to: endDate };
      seats = seatsLeft(batch.capacity, await repos.enrolments.spansForBatch(batch.id, range), range); // K-24
      if (seats === 0) problems.push({ code: 'BATCH_FULL', message: 'This batch is full for those dates. Raise its capacity in Classes → Batches or pick another batch.' });
      if (input.childId) {
        const others: KidEnrolmentView[] = (await repos.enrolments.forChild(input.childId)).map((e) => ({ status: e.status, firstSessionDate: e.firstSessionDate, endDate: e.endDate, withdrawnOn: e.withdrawnOn, programId: e.programId, batch: e.batch }));
        const conflict = kidConflict(others, { programId: program.id, batch }, range); // K-25, K-26
        if (conflict) problems.push(conflict);
      }
    }
    return { firstSessionDate, endDate, sessionsTotal, ageMonths, ageBand: { min: program.minAgeMonths, max: program.maxAgeMonths }, outsideAgeBand, seatsLeft: seats, problems, programId: program.id, planId: membership?.id ?? null, programFamily: program.family };
  }

  /** Throws the first blocking problem; an age-band problem is allowed with a written reason (K-23). */
  private assertAllowed(plan: EnrolmentPlan, override: string | null | undefined): void {
    const blocking = plan.problems.find((p) => BLOCKING.has(p.code));
    if (blocking) {
      if (blocking.code === 'ALREADY_ENROLLED') throw new CodedConflictError(blocking.code, blocking.message);
      throw new BusinessRuleError(blocking.code, blocking.message);
    }
    const band = plan.problems.find((p) => p.code === 'OUTSIDE_AGE_BAND');
    if (band && (override?.trim().length ?? 0) < 3) throw new BusinessRuleError(band.code, band.message, band.details);
  }

  private auditShape(e: { id: string; batchId: string; planId: string | null; termNo: number; startDate: string; firstSessionDate: string; endDate: string; sessionsTotal: number }, plan: EnrolmentPlan) {
    return { batchId: e.batchId, planId: e.planId, termNo: e.termNo, startDate: e.startDate, firstSessionDate: e.firstSessionDate, endDate: e.endDate, sessionsTotal: e.sessionsTotal, outsideAgeBand: plan.outsideAgeBand };
  }
}
