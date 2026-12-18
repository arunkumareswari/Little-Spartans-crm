import type { IdempotencyRequest } from '../../db/idempotency.js';
import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, ForbiddenError, NotFoundError, ValidationError } from '../../core/errors.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { daysBetween, istDateTimeToUtc, todayIst } from '../../lib/time-ist.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { DomainEventRepository } from '../events/domain-event.repository.js';
import type { AssignmentRepository } from '../assignments/assignment.repository.js';
import type { CoachRepository } from '../coaches/coach.repository.js';
import type { BatchRepository } from './batch.repository.js';
import type { ClassPlanRepository, SessionDetails } from './class-plan.repository.js';
import type { SessionRepository } from './session.repository.js';

export type ClassPlanRepos = {
  classPlan: ClassPlanRepository;
  classSessions: SessionRepository;
  assignments: AssignmentRepository;
  coaches: CoachRepository;
  batches: BatchRepository;
  events: DomainEventRepository;
  audit: AuditRepository;
};

export interface AddClassesInput extends SessionDetails {
  batchId: string;
  dates: string[];
  startTime: string;
  endTime: string;
}

export type SkipReason = 'HOLIDAY' | 'CLASH';

const MAX_RANGE_DAYS = 62;
const istTime = (at: Date) => new Date(at.getTime() + 330 * 60_000).toISOString().slice(11, 16);

/**
 * The Class Schedule screen beyond the batch calendar.
 * CS-01 extra classes only from today on; CS-02 only for an active batch; CS-03 never on a holiday or over another class
 * of the batch; CS-04 a class is completed only once it has started.
 */
export class ClassPlanService {
  constructor(private readonly deps: { uow: UnitOfWork<ClassPlanRepos>; clock: Clock }) {}

  async read(from: string, to: string) {
    if (to < from || daysBetween(from, to) > MAX_RANGE_DAYS) {
      throw new ValidationError(`Choose a range of at most ${MAX_RANGE_DAYS} days`);
    }
    const { classPlan } = this.deps.uow.repos;
    const [details, dayNotes] = await Promise.all([classPlan.detailsInRange(from, to), classPlan.dayNotesInRange(from, to)]);
    return { details, dayNotes };
  }

  /** Returns the new classes' ids too, so the screen can give them their coaches. */
  addClasses(actor: ActorContext, input: AddClassesInput, idempotency?: IdempotencyRequest): Promise<{ created: number; sessionIds: string[]; skipped: Array<{ date: string; reason: SkipReason }> }> {
    return this.deps.uow.run(async (repos) => {
      const today = todayIst(this.deps.clock.now());
      if (input.endTime <= input.startTime) throw new BusinessRuleError('END_BEFORE_START', 'The class must end after it starts.');
      if (input.dates.some((d) => d < today)) throw new BusinessRuleError('DATE_IN_PAST', 'Classes can only be added from today on.'); // CS-01
      const batch = await this.requireActiveBatch(repos, input.batchId);

      const sessionIds: string[] = [];
      const skipped: Array<{ date: string; reason: SkipReason }> = [];
      for (const date of [...new Set(input.dates)].sort()) {
        const added = await this.addOne(repos, batch, date, input.startTime, input.endTime, input);
        if (typeof added === 'string') sessionIds.push(added);
        else skipped.push({ date, reason: added.skip });
      }
      const created = sessionIds.length;
      await repos.audit.append(auditFrom(actor, { action: 'session.add', entityType: 'batch', entityId: batch.id, after: { dates: input.dates, startTime: input.startTime, endTime: input.endTime, created, skipped } }));
      return { created, sessionIds, skipped };
    }, idempotency);
  }

  /** Copies the standing classes of one day onto another as extra classes. */
  copyDay(actor: ActorContext, from: string, to: string): Promise<{ created: number; skipped: number }> {
    return this.deps.uow.run(async (repos) => {
      if (from === to) throw new BusinessRuleError('SAME_DAY', 'Choose two different days.');
      if (to < todayIst(this.deps.clock.now())) throw new BusinessRuleError('DATE_IN_PAST', 'Classes can only be added from today on.');
      const source = await repos.classPlan.classesOn(from);
      if (source.length === 0) throw new BusinessRuleError('NOTHING_TO_COPY', `There are no classes on ${from}.`);

      let created = 0;
      for (const s of source) {
        const batch = await repos.batches.findById(s.batchId);
        if (!batch || batch.status !== 'ACTIVE') continue; // CS-02
        const added = await this.addOne(repos, batch, to, istTime(s.startTime), istTime(s.endTime), s);
        if (typeof added === 'string') created++;
      }
      await repos.audit.append(auditFrom(actor, { action: 'session.copy_day', entityType: 'day', entityId: null, after: { from, to, created } }));
      return { created, skipped: source.length - created };
    });
  }

  saveDetails(actor: ActorContext, sessionId: string, details: SessionDetails): Promise<void> {
    return this.deps.uow.run(async (repos) => {
      if (!(await repos.classSessions.findById(sessionId))) throw new NotFoundError('Session', sessionId);
      await repos.classPlan.saveDetails(sessionId, details);
      await repos.audit.append(auditFrom(actor, { action: 'session.details', entityType: 'session', entityId: sessionId, after: details }));
    });
  }

  /** CS-04. A coach completes only a class they are assigned to; the Admin can complete any. `highlights` and `notes` are what the coach wrote. */
  complete(actor: ActorContext, sessionId: string, input: { highlights?: string; notes?: string } = {}): Promise<void> {
    return this.deps.uow.run(async (repos) => {
      const session = await repos.classSessions.findById(sessionId);
      if (!session) throw new NotFoundError('Session', sessionId);
      if (actor.role === 'COACH') {
        const coach = await repos.coaches.findByUserId(actor.userId);
        const assigned = coach && (await repos.assignments.liveForSessions([sessionId])).some((a) => a.coachId === coach.id);
        if (!assigned) throw new ForbiddenError('You are not assigned to this class.');
      }
      if (session.status !== 'SCHEDULED' || session.startAt > this.deps.clock.now()) {
        throw new BusinessRuleError('SESSION_NOT_COMPLETABLE', 'Only a scheduled class that has started can be marked completed.'); // CS-04
      }
      await repos.classPlan.markCompleted(sessionId);
      const highlights = input.highlights?.trim();
      const notes = input.notes?.trim();
      if (highlights || notes) await repos.classPlan.saveDetails(sessionId, { ...(highlights ? { highlights } : {}), ...(notes ? { notes } : {}) });
      await repos.audit.append(auditFrom(actor, { action: 'session.complete', entityType: 'session', entityId: sessionId, before: { status: session.status }, after: { status: 'COMPLETED', hasHighlights: Boolean(highlights) } }));
    });
  }

  saveDayNote(actor: ActorContext, date: string, note: string): Promise<void> {
    return this.deps.uow.run(async ({ classPlan }) => {
      await classPlan.saveDayNote(date, note.trim(), actor.userId);
    });
  }

  private async requireActiveBatch(repos: ClassPlanRepos, batchId: string) {
    const batch = await repos.batches.findById(batchId);
    if (!batch) throw new NotFoundError('Batch', batchId);
    if (batch.status !== 'ACTIVE') throw new BusinessRuleError('BATCH_NOT_ACTIVE', 'Classes can only be added to an active batch.'); // CS-02
    return batch;
  }

  /** The new class's id, or why the day was skipped. */
  private async addOne(repos: ClassPlanRepos, batch: { id: string; centerId: string }, date: string, startTime: string, endTime: string, details: SessionDetails): Promise<string | { skip: SkipReason }> {
    if (await repos.classPlan.isHoliday(date, batch.centerId, batch.id)) return { skip: 'HOLIDAY' };
    const startAt = istDateTimeToUtc(date, startTime);
    const endAt = istDateTimeToUtc(date, endTime);
    if (await repos.classSessions.overlapsInBatch(batch.id, startAt, endAt)) return { skip: 'CLASH' }; // CS-03
    const session = await repos.classSessions.create({ batchId: batch.id, origin: 'EXTRA', occurrenceDate: null, sessionDate: date, startAt, endAt, status: 'SCHEDULED', holidayId: null });
    await repos.classPlan.saveDetails(session.id, { title: details.title ?? null, venue: details.venue ?? null, notes: details.notes ?? null });
    await repos.events.append('SESSION_ADDED', { sessionId: session.id, batchId: batch.id });
    return session.id;
  }
}
