import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, CodedConflictError, NotFoundError } from '../../core/errors.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import { todayIst } from '../../lib/time-ist.js';
import { auditFrom } from '../audit/audit.repository.js';
import { ageInMonths, inAgeBand } from '../kids/age.js';
import type { BookingRecord, BookingView, Candidate, CompBookingStatus, CompCreditStatus, CompensationCenterSummary, CreditView } from './compensation.repository.js';

export type CompensationRepos = Pick<Repositories, 'locks' | 'compensation' | 'audit' | 'events'>;

const DAY_MS = 86_400_000;
const LEAD_HOURS = 24;
const LOOKAHEAD_DAYS = 60;

const clashes = (c: Candidate, busy: ReadonlyArray<{ startAt: Date; endAt: Date }>): boolean => busy.some((b) => b.startAt < c.endAt && c.startAt < b.endAt);

export interface EligibleSession {
  sessionId: string;
  sessionDate: string;
  startAt: Date;
  endAt: Date;
  batch: { id: string; name: string };
  center: { id: string; name: string };
  program: { id: string; name: string };
  seatsLeft: number;
  coaches: string[];
}

/** What the class is for: one credit to spend, a booking to move, or (neither) any credit of the kid. */
export interface BookingFor {
  creditId?: string | undefined;
  bookingId?: string | undefined;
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
 *  CP-11 The session does not overlap another class of the kid.
 *  CP-12 A booking can be moved to another session (same credit, same rules). A booking whose class was cancelled can still be moved or cancelled later.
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

  async bookings(filter: { childId?: string | undefined; centerId?: string | undefined; status?: CompBookingStatus | undefined; from?: string | undefined; to?: string | undefined; page: number; limit: number }): Promise<{ items: BookingView[]; total: number; page: number; limit: number }> {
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

  /** The credits a class could use, the first to expire at the front. */
  private async creditsFor(compensation: CompensationRepos['compensation'], childId: string, use: BookingFor): Promise<Array<{ id: string; expiresOn: string }>> {
    if (use.bookingId) {
      const booking = await compensation.findBooking(use.bookingId);
      const credit = booking?.childId === childId && booking.status === 'CONFIRMED' ? await compensation.creditOfBooking(use.bookingId) : null;
      return credit && credit.expiresOn >= this.today() ? [credit] : [];
    }
    const credits = await compensation.spendable(childId, this.today());
    return use.creditId ? credits.filter((c) => c.id === use.creditId) : credits;
  }

  /** Make-up sessions this kid can be booked into (CP-02..CP-05, CP-11). */
  async eligibleSessions(childId: string, use: BookingFor = {}): Promise<{ balance: number; sessions: EligibleSession[] }> {
    const { compensation } = this.repos;
    const kid = await compensation.child(childId);
    if (!kid) throw new NotFoundError('Kid', childId);
    const today = this.today();
    const credits = await this.creditsFor(compensation, childId, use);
    if (credits.length === 0) return { balance: 0, sessions: [] };
    const validUntil = credits.map((c) => c.expiresOn).sort().at(-1)!;
    const now = this.deps.clock.now();
    const maxDate = new Date(Math.min(new Date(`${validUntil}T00:00:00Z`).getTime(), new Date(`${today}T00:00:00Z`).getTime() + LOOKAHEAD_DAYS * DAY_MS)).toISOString().slice(0, 10);
    const [candidates, busy, moving] = await Promise.all([
      compensation.candidates({ minStart: new Date(now.getTime() + LEAD_HOURS * 3_600_000), maxDate }),
      compensation.busy(childId, today, maxDate, use.bookingId),
      use.bookingId ? compensation.findBooking(use.bookingId) : null,
    ]);
    const sessions = candidates
      .filter((c) => !this.eligible(c, kid, validUntil, now) && !clashes(c, busy) && c.sessionId !== moving?.sessionId)
      .map((c) => ({ sessionId: c.sessionId, sessionDate: c.sessionDate, startAt: c.startAt, endAt: c.endAt, batch: { id: c.batch.id, name: c.batch.name }, center: c.center, program: c.program, seatsLeft: c.batch.capacity - c.taken, coaches: c.coaches }));
    return { balance: credits.length, sessions };
  }

  /** Locks the class and checks every booking rule; gives the credit to use. */
  private async checkSeat({ locks, compensation }: CompensationRepos, childId: string, sessionId: string, use: BookingFor): Promise<{ id: string; expiresOn: string }> {
    const kid = await compensation.child(childId);
    if (!kid) throw new NotFoundError('Kid', childId);
    const found = await compensation.candidate(sessionId);
    if (!found) throw new BusinessRuleError('SESSION_NOT_AVAILABLE', 'That session is not open for bookings.');
    await locks.batch(found.batch.id); // CC-01: then count again, so a seat taken meanwhile is seen
    const candidate = await compensation.candidate(sessionId);
    if (!candidate) throw new BusinessRuleError('SESSION_NOT_AVAILABLE', 'That session is not open for bookings.');
    const credits = (await this.creditsFor(compensation, childId, use)).filter((c) => c.expiresOn >= candidate.sessionDate);
    if (credits.length === 0) throw new BusinessRuleError('NO_CREDIT', 'This kid has no compensation class that is valid on that date.');
    const reason = this.eligible(candidate, kid, credits[0]!.expiresOn, this.deps.clock.now());
    const messages: Record<string, string> = {
      TOO_SOON: 'A compensation class must start at least 24 hours from now.',
      AFTER_EXPIRY: 'That date is after the compensation expires.',
      AGE_BAND: "That session's program is not for this kid's age.",
      FULL: 'That session is full.',
    };
    if (reason) throw new BusinessRuleError(reason === 'AGE_BAND' ? 'AGE_BAND_MISMATCH' : reason === 'FULL' ? 'SESSION_FULL' : reason, messages[reason]!);
    if (await compensation.onRegularRoster(childId, candidate.batch.id, candidate.sessionDate)) throw new BusinessRuleError('ALREADY_ENROLLED', 'This kid already attends that session as part of their own class.');
    if (await compensation.liveBooking(childId, sessionId)) throw new CodedConflictError('ALREADY_BOOKED', 'This kid is already booked into that session.');
    if (clashes(candidate, await compensation.busy(childId, candidate.sessionDate, candidate.sessionDate, use.bookingId))) throw new BusinessRuleError('TIME_CLASH', 'This kid has another class at that time.');
    return credits[0]!;
  }

  /** CP-02..CP-06, CP-11: the Admin books a make-up session for a kid. */
  assign(actor: ActorContext, childId: string, sessionId: string, creditId?: string): Promise<{ id: string }> {
    return this.deps.uow.run(async (repos) => {
      const { compensation, audit, events } = repos;
      const credit = await this.checkSeat(repos, childId, sessionId, { creditId });
      if (!(await compensation.setCreditStatus(credit.id, ['AVAILABLE'], 'USED'))) throw new CodedConflictError('CREDIT_TAKEN', 'That compensation was just used. Try again.');
      const id = await compensation.createBooking({ creditId: credit.id, childId, sessionId, by: actor.userId });
      await audit.append(auditFrom(actor, { action: 'compensation.assign', entityType: 'compensation_booking', entityId: id, after: { childId, sessionId, creditId: credit.id } }));
      await events.append('COMP_CONFIRMED', { bookingId: id, childId, sessionId });
      return { id };
    });
  }

  private assertChangeable(booking: BookingRecord): void {
    if (booking.status !== 'CONFIRMED') throw new CodedConflictError('BOOKING_NOT_CONFIRMED', 'Only a confirmed booking that has not been attended can be changed.');
    const classHappens = booking.sessionStatus === 'SCHEDULED' || booking.sessionStatus === 'COMPLETED';
    if (classHappens && booking.sessionStartAt.getTime() <= this.deps.clock.now().getTime()) throw new BusinessRuleError('SESSION_STARTED', 'That session has already started.');
  }

  /** CP-12: the booking is closed and a new one is made with the same credit, all or nothing. */
  move(actor: ActorContext, id: string, sessionId: string): Promise<{ id: string }> {
    return this.deps.uow.run(async (repos) => {
      const { compensation, audit, events } = repos;
      const booking = await compensation.findBooking(id);
      if (!booking) throw new NotFoundError('Compensation booking', id);
      this.assertChangeable(booking);
      const credit = await this.checkSeat(repos, booking.childId, sessionId, { bookingId: id });
      if (!(await compensation.setBookingStatus(id, ['CONFIRMED'], 'CANCELLED', 'Moved to another class'))) throw new CodedConflictError('BOOKING_NOT_CONFIRMED', 'This booking has already changed.');
      const next = await compensation.createBooking({ creditId: credit.id, childId: booking.childId, sessionId, by: actor.userId });
      await audit.append(auditFrom(actor, { action: 'compensation.move', entityType: 'compensation_booking', entityId: next, before: { bookingId: id, sessionId: booking.sessionId }, after: { bookingId: next, sessionId } }));
      await events.append('COMP_CONFIRMED', { bookingId: next, childId: booking.childId, sessionId });
      return { id: next };
    });
  }

  /** CP-07. */
  cancel(actor: ActorContext, id: string, reason: string): Promise<void> {
    return this.deps.uow.run(async ({ compensation, audit, events }) => {
      const booking = await compensation.findBooking(id);
      if (!booking) throw new NotFoundError('Compensation booking', id);
      this.assertChangeable(booking);
      if (!(await compensation.setBookingStatus(id, ['CONFIRMED'], 'CANCELLED', reason.trim()))) throw new CodedConflictError('BOOKING_NOT_CONFIRMED', 'This booking has already changed.');
      const credit = await compensation.creditOfBooking(id);
      if (credit) await compensation.setCreditStatus(credit.id, ['USED'], 'AVAILABLE');
      await audit.append(auditFrom(actor, { action: 'compensation.cancel', entityType: 'compensation_booking', entityId: id, before: { status: 'CONFIRMED' }, after: { status: 'CANCELLED' }, reason }));
      await events.append('COMP_CANCELLED', { bookingId: id, childId: booking.childId });
    });
  }
}
