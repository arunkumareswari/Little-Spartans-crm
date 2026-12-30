import { NoEnrolmentListener, type EnrolmentCalendarListener } from './enrolment-listener.js';
import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, NotFoundError, ValidationError } from '../../core/errors.js';
import type { ConfirmedChange } from '../../core/pagination.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { daysBetween, istDateTimeToUtc, isoToDate, todayIst } from '../../lib/time-ist.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { DomainEventRepository } from '../events/domain-event.repository.js';
import type { BatchRepository } from './batch.repository.js';
import { addMinutesToTime, coveringHoliday, minutesOf, validateTimes, type FieldProblem } from './calendar.js';
import type { HolidayRepository } from './holiday.repository.js';
import type { SessionMoveListener } from './enrolment-listener.js';
import type { SessionDependencies } from './session-dependencies.js';
import type { SessionRecord, SessionView } from './scheduling.types.js';
import type { SessionListFilter, SessionRepository } from './session.repository.js';

export type SessionRepos = {
  classSessions: SessionRepository;
  holidays: HolidayRepository;
  batches: Pick<BatchRepository, 'findById'>;
  events: DomainEventRepository;
  audit: AuditRepository;
};

export interface SessionLink {
  id: string;
  sessionDate: string;
  startAt: Date;
  endAt: Date;
  status: SessionRecord['status'];
}

export interface SessionDetail extends SessionView {
  rescheduledTo: SessionLink | null;
  rescheduledFrom: SessionLink | null;
}

export interface RescheduleTarget {
  date: string;
  startTime: string;
  /** Defaults to start time + the batch's session length. */
  endTime?: string | undefined;
}

export const MAX_LIST_RANGE_DAYS = 62;
const HOLIDAY_REMOVED_REASON = 'Holiday removed';

const toLink = (s: SessionRecord): SessionLink => ({ id: s.id, sessionDate: s.sessionDate, startAt: s.startAt, endAt: s.endAt, status: s.status });

/** Class sessions: calendar reads plus one-off cancel and reschedule. Plan S-50 … S-54. */
const NO_LISTENER = new NoEnrolmentListener();

export class SessionService {
  constructor(private readonly deps: { uow: UnitOfWork<SessionRepos>; clock: Clock; enrolments?: EnrolmentCalendarListener; moves?: SessionMoveListener; dependencies?: SessionDependencies }) {}

  private get listener(): EnrolmentCalendarListener {
    return this.deps.enrolments ?? NO_LISTENER;
  }

  async list(filter: SessionListFilter): Promise<SessionView[]> {
    const problems: FieldProblem[] = [];
    if (filter.to < filter.from) problems.push({ path: 'to', message: 'The end date cannot be before the start date' });
    else if (daysBetween(filter.from, filter.to) > MAX_LIST_RANGE_DAYS) problems.push({ path: 'to', message: `Choose a range of at most ${MAX_LIST_RANGE_DAYS} days` });
    if (problems.length > 0) throw new ValidationError('Please fix the highlighted fields', problems);
    return this.deps.uow.repos.classSessions.list(filter);
  }

  async get(id: string): Promise<SessionDetail> {
    const { classSessions } = this.deps.uow.repos;
    const view = await classSessions.findViewById(id);
    if (!view) throw new NotFoundError('Session', id);
    const [to, from] = await Promise.all([
      view.rescheduledToId ? classSessions.findById(view.rescheduledToId) : null,
      view.rescheduledFromId ? classSessions.findById(view.rescheduledFromId) : null,
    ]);
    const { rescheduledToId: _to, rescheduledFromId: _from, ...session } = view;
    return { ...session, rescheduledTo: to ? toLink(to) : null, rescheduledFrom: from ? toLink(from) : null };
  }

  /** S-50. */
  cancel(actor: ActorContext, id: string, change: ConfirmedChange, options: { grantCompCredit?: boolean | undefined }): Promise<SessionRecord> {
    return this.deps.uow.run(async (repos) => {
      const { classSessions, events, audit } = repos;
      const session = await classSessions.findById(id);
      if (!session) throw new NotFoundError('Session', id);
      if (session.status !== 'SCHEDULED' || session.sessionDate < todayIst(this.deps.clock.now())) {
        throw new BusinessRuleError('SESSION_NOT_CANCELLABLE', 'Only upcoming sessions that are still scheduled can be cancelled.');
      }
      const compCreditGranted = options.grantCompCredit === true;
      const cancelled = await classSessions.cancel(id, { reason: change.reason, at: this.deps.clock.now(), by: actor.userId, compCreditGranted });
      await this.listener.batchCalendarChanged(repos, actor, session.batchId); // K-33: no comp credit moves the end date
      await events.append('SESSION_CANCELLED', { sessionId: id, compCreditGranted }); // S-54
      await audit.append(auditFrom(actor, { action: 'session.cancel', entityType: 'session', entityId: id, before: session, after: cancelled, reason: change.reason }));
      return cancelled;
    });
  }

  /** S-51 … S-54. */
  reschedule(actor: ActorContext, id: string, change: ConfirmedChange, target: RescheduleTarget): Promise<{ from: SessionRecord; to: SessionRecord }> {
    return this.deps.uow.run((repos) => this.rescheduleIn(repos, actor, id, change, target));
  }

  /** The same move inside a transaction that is already open (a holiday that moves its classes, S-47). */
  async rescheduleIn(repos: SessionRepos, actor: ActorContext, id: string, change: ConfirmedChange, target: RescheduleTarget): Promise<{ from: SessionRecord; to: SessionRecord }> {
    const { classSessions, holidays, batches, events, audit } = repos;
    const now = this.deps.clock.now();
    const session = await classSessions.findById(id);
    if (!session) throw new NotFoundError('Session', id);
    if (session.status !== 'SCHEDULED' || session.startAt <= now) {
      throw new BusinessRuleError('SESSION_NOT_RESCHEDULABLE', 'Only upcoming sessions that are still scheduled can be moved.'); // S-51
    }
    const batch = (await batches.findById(session.batchId))!;
    const endTime = target.endTime ?? addMinutesToTime(target.startTime, minutesOf(batch.endTime) - minutesOf(batch.startTime));

    const problems: FieldProblem[] = [];
    try {
      isoToDate(target.date);
      if (target.date < todayIst(now)) problems.push({ path: 'date', message: 'Choose today or a later date' });
    } catch {
      problems.push({ path: 'date', message: 'Enter a valid date' });
    }
    if (endTime === null) problems.push({ path: 'endTime', message: 'The session would run past midnight. Choose an earlier start time or an end time.' });
    else problems.push(...validateTimes(target.startTime, endTime));
    if (problems.length === 0 && istDateTimeToUtc(target.date, target.startTime) <= now) problems.push({ path: 'startTime', message: 'Choose a time that has not passed yet' });
    if (problems.length > 0 || endTime === null) throw new ValidationError('Please fix the highlighted fields', problems);

    const startAt = istDateTimeToUtc(target.date, target.startTime);
    const endAt = istDateTimeToUtc(target.date, endTime);

    const dayHolidays = await holidays.overlapping({ from: target.date, to: target.date });
    if (coveringHoliday(dayHolidays, { date: target.date, batchId: session.batchId, centerId: session.centerId })) throw new BusinessRuleError('TARGET_IS_HOLIDAY', 'That date is a holiday. Choose another date.'); // S-52
    if (await classSessions.overlapsInBatch(session.batchId, startAt, endAt, id)) {
      throw new BusinessRuleError('TARGET_CLASH', 'This batch already has a session at that time. Choose another time.'); // S-52
    }

    const created = await classSessions.create({
      batchId: session.batchId, origin: 'RESCHEDULE', occurrenceDate: null, sessionDate: target.date, startAt, endAt, status: 'SCHEDULED', holidayId: null, // S-53
    });
    await classSessions.markRescheduled(id, created.id);
    // M3: move the roster (enrolled kids, demo bookings) from `session` to `created` here.
    const moved = await this.deps.moves?.sessionRescheduled(repos, actor, { fromSessionId: id, toSessionId: created.id, startAt: created.startAt, endAt: created.endAt }); // coaches follow the session
    await this.listener.batchCalendarChanged(repos, actor, session.batchId); // K-33
    await events.append('SESSION_RESCHEDULED', { fromSessionId: id, toSessionId: created.id }); // S-54
    await audit.append(auditFrom(actor, { action: 'session.reschedule', entityType: 'session', entityId: id, before: session, after: { ...created, ...(moved ? { coachesCarried: moved.carried, coachesDropped: moved.dropped } : {}) }, reason: change.reason }));
    return { from: { ...session, status: 'RESCHEDULED', rescheduledToSessionId: created.id }, to: created };
  }

  /**
   * The holiday that moved this class is gone: the class is held on its own date again and the new date is
   * dropped. Left as it is when either date is over, or the class has been changed again since (S-47).
   */
  async restoreIn(repos: SessionRepos, actor: ActorContext, id: string, change: ConfirmedChange): Promise<boolean> {
    const { classSessions, events, audit } = repos;
    const now = this.deps.clock.now();
    const session = await classSessions.findById(id);
    if (!session || session.status !== 'RESCHEDULED' || !session.rescheduledToSessionId || session.startAt <= now) return false;
    const moved = await classSessions.findById(session.rescheduledToSessionId);
    if (!moved || moved.status !== 'SCHEDULED' || moved.startAt <= now) return false;

    await classSessions.restoreMoved(id);
    await this.deps.moves?.sessionRescheduled(repos, actor, { fromSessionId: moved.id, toSessionId: id, startAt: session.startAt, endAt: session.endAt }); // coaches come back
    const withData = await this.deps.dependencies?.hasDependents([moved.id]);
    if (withData?.has(moved.id)) await classSessions.cancel(moved.id, { reason: HOLIDAY_REMOVED_REASON, at: now, by: actor.userId, compCreditGranted: false });
    else await classSessions.deleteMany([moved.id]);
    await this.listener.batchCalendarChanged(repos, actor, session.batchId);
    await events.append('SESSION_RESCHEDULED', { fromSessionId: moved.id, toSessionId: id });
    await audit.append(auditFrom(actor, { action: 'session.restore', entityType: 'session', entityId: id, before: moved, after: session, reason: change.reason }));
    return true;
  }
}
