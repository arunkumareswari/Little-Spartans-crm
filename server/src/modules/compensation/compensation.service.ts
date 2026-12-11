import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, CodedConflictError, NotFoundError } from '../../core/errors.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import { todayIst } from '../../lib/time-ist.js';
import { auditFrom } from '../audit/audit.repository.js';
import { ageInMonths, inAgeBand } from '../kids/age.js';
import type { BookingView, Candidate, CompBookingStatus, CompCreditStatus, CompensationCenterSummary, CreditView } from './compensation.repository.js';

export type CompensationRepos = Pick<Repositories, 'locks' | 'compensation' | 'audit' | 'events'>;

const DAY_MS = 86_400_000;
const LEAD_HOURS = 24;
const LOOKAHEAD_DAYS = 60;

export interface EligibleSession {
  sessionId: string;
  sessionDate: string;
  startAt: Date;
  endAt: Date;
  batch: { id: string; name: string };
  center: { id: string; name: string };
  program: { id: string; name: string };
  seatsLeft: number;
}

/**
 * Compensation (COMP-01..06, BR-15..20). A kid marked ABSENT in a regular session earns a credit that lasts until their enrolment ends;
 * the Admin spends it on a make-up session. (Parents requesting for themselves, and breaks, come with the parent portal.)
 *  CP-01 The credit is created by attendance (see AttendanceService) and shown here, expired ones flagged by date.
 *  CP-02 A make-up needs a spendable credit that is still valid on the session date (BR-17).
 *  CP-03 The session starts at least 24 hours from now (BR-16).
 *  CP-04 The program's age band fits the kid on that date, any centre (BR-18).
 *  CP-05 The session has a seat left; the kid is not already on that session's regular roster or booked into it.
 *  CP-06 The booking is confirmed straight away and the credit is used (BR-20); the kid joins that session's roster.
 *  CP-07 Cancelling a booking before the session releases the credit.
 */
export class CompensationService {
  constructor(private readonly deps: { uow: UnitOfWork<CompensationRepos>; clock: Clock }) {}

  private get repos(): CompensationRepos {
    return this.deps.uow.repos;
  }

  private today(): string {
    return todayIst(this.deps.clock.now());
  }

  /** Credits with the date rule applied: an AVAILABLE credit past its expiry is shown EXPIRED. */
  /** Counts for one centre (Admin and Super Coach); no kid is named. */
  centerSummary(centerId: string): Promise<CompensationCenterSummary> {
    return this.repos.compensation.centerSummary(centerId, this.today());
  }

  async credits(filter: { childId?: string | undefined; status?: CompCreditStatus | undefined; page: number; limit: number }): Promise<{ items: Array<CreditView & { spendable: boolean }>; total: number; page: number; limit: number }> {
    const today = this.today();
    const found = await this.repos.compensation.listCredits({ ...filter, today });
    const items = found.items.map((c) => {
      const expired = c.status === 'AVAILABLE' && c.expiresOn < today;
      return { ...c, status: expired ? ('EXPIRED' as const) : c.status, spendable: c.status === 'AVAILABLE' && !expired };
    });
    return { items, total: found.total, page: filter.page, limit: filter.limit };
  }

  async bookings(filter: { childId?: string | undefined; status?: CompBookingStatus | undefined; from?: string | undefined; to?: string | undefined; page: number; limit: number }): Promise<{ items: BookingView[]; total: number; page: number; limit: number }> {
    const found = await this.repos.compensation.listBookings(filter);
    return { ...found, page: filter.page, limit: filter.limit };
  }

  private eligible(c: Candidate, kid: { dob: string }, creditsValidUntil: string, now: Date): string | null {
    if (c.startAt.getTime() < now.getTime() + LEAD_HOURS * 3_600_000) return 'TOO_SOON';
    if (c.sessionDate > creditsValidUntil) return 'AFTER_EXPIRY';
    if (!inAgeBand(ageInMonths(kid.dob, c.sessionDate), c.program)) return 'AGE_BAND';
    if (c.taken >= c.batch.capacity) return 'FULL';
    return null;
  }

  /** Make-up sessions this kid can be booked into (CP-02..CP-05). */
  async eligibleSessions(childId: string): Promise<{ balance: number; sessions: EligibleSession[] }> {
    const { compensation } = this.repos;
    const kid = await compensation.child(childId);
    if (!kid) throw new NotFoundError('Kid', childId);
    const today = this.today();
    const credits = await compensation.spendable(childId, today);
    if (credits.length === 0) return { balance: 0, sessions: [] };
    const validUntil = credits.map((c) => c.expiresOn).sort().at(-1)!;
    const now = this.deps.clock.now();
    const maxDate = new Date(Math.min(new Date(`${validUntil}T00:00:00Z`).getTime(), new Date(`${today}T00:00:00Z`).getTime() + LOOKAHEAD_DAYS * DAY_MS)).toISOString().slice(0, 10);
    const out: EligibleSession[] = [];
    for (const c of await compensation.candidates({ minStart: new Date(now.getTime() + LEAD_HOURS * 3_600_000), maxDate })) {
      if (this.eligible(c, kid, validUntil, now)) continue;
      if ((await compensation.onRegularRoster(childId, c.batch.id, c.sessionDate)) || (await compensation.liveBooking(childId, c.sessionId))) continue;
      out.push({ sessionId: c.sessionId, sessionDate: c.sessionDate, startAt: c.startAt, endAt: c.endAt, batch: { id: c.batch.id, name: c.batch.name }, center: c.center, program: c.program, seatsLeft: c.batch.capacity - c.taken });
    }
    return { balance: credits.length, sessions: out };
  }

  /** CP-02..CP-06: the Admin books a make-up session for a kid. */
  assign(actor: ActorContext, childId: string, sessionId: string): Promise<{ id: string }> {
    return this.deps.uow.run(async ({ locks, compensation, audit, events }) => {
      const kid = await compensation.child(childId);
      if (!kid) throw new NotFoundError('Kid', childId);
      const found = await compensation.candidate(sessionId);
      if (!found) throw new BusinessRuleError('SESSION_NOT_AVAILABLE', 'That session is not open for bookings.');
      await locks.batch(found.batch.id); // CC-01: then count again, so a seat taken meanwhile is seen
      const candidate = await compensation.candidate(sessionId);
      if (!candidate) throw new BusinessRuleError('SESSION_NOT_AVAILABLE', 'That session is not open for bookings.');
      const credits = (await compensation.spendable(childId, this.today())).filter((c) => c.expiresOn >= candidate.sessionDate);
      if (credits.length === 0) throw new BusinessRuleError('NO_CREDIT', 'This kid has no compensation credit that is valid on that date.');
      const reason = this.eligible(candidate, kid, credits[0]!.expiresOn, this.deps.clock.now());
      const messages: Record<string, string> = {
        TOO_SOON: 'A make-up session must start at least 24 hours from now.',
        AFTER_EXPIRY: 'That date is after the credit expires.',
        AGE_BAND: "That session's program is not for this kid's age.",
        FULL: 'That session is full.',
      };
      if (reason) throw new BusinessRuleError(reason === 'AGE_BAND' ? 'AGE_BAND_MISMATCH' : reason === 'FULL' ? 'SESSION_FULL' : reason, messages[reason]!);
      if (await compensation.onRegularRoster(childId, candidate.batch.id, candidate.sessionDate)) throw new BusinessRuleError('ALREADY_ENROLLED', 'This kid already attends that session as part of their own class.');
      if (await compensation.liveBooking(childId, sessionId)) throw new CodedConflictError('ALREADY_BOOKED', 'This kid is already booked into that session.');
      const credit = credits[0]!;
      if (!(await compensation.setCreditStatus(credit.id, ['AVAILABLE'], 'USED'))) throw new CodedConflictError('CREDIT_TAKEN', 'That credit was just used. Try again.');
      const id = await compensation.createBooking({ creditId: credit.id, childId, sessionId, by: actor.userId });
      await audit.append(auditFrom(actor, { action: 'compensation.assign', entityType: 'compensation_booking', entityId: id, after: { childId, sessionId, creditId: credit.id } }));
      await events.append('COMP_CONFIRMED', { bookingId: id, childId, sessionId });
      return { id };
    });
  }

  /** CP-07. */
  cancel(actor: ActorContext, id: string, reason: string): Promise<void> {
    return this.deps.uow.run(async ({ compensation, audit, events }) => {
      const booking = await compensation.findBooking(id);
      if (!booking) throw new NotFoundError('Compensation booking', id);
      if (booking.status !== 'CONFIRMED') throw new CodedConflictError('BOOKING_NOT_CONFIRMED', 'Only a confirmed booking that has not been attended can be cancelled.');
      if (booking.sessionStartAt.getTime() <= this.deps.clock.now().getTime()) throw new BusinessRuleError('SESSION_STARTED', 'That session has already started.');
      if (!(await compensation.setBookingStatus(id, ['CONFIRMED'], 'CANCELLED', reason.trim()))) throw new CodedConflictError('BOOKING_NOT_CONFIRMED', 'This booking has already changed.');
      const credit = await compensation.creditOfBooking(id);
      if (credit) await compensation.setCreditStatus(credit.id, ['USED'], 'AVAILABLE');
      await audit.append(auditFrom(actor, { action: 'compensation.cancel', entityType: 'compensation_booking', entityId: id, before: { status: 'CONFIRMED' }, after: { status: 'CANCELLED' }, reason }));
      await events.append('COMP_CANCELLED', { bookingId: id, childId: booking.childId });
    });
  }
}
