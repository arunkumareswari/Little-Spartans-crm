import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from '../../core/errors.js';
import type { ConfirmedChange, Page } from '../../core/pagination.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { addDays, istDateTimeToUtc, todayIst } from '../../lib/time-ist.js';
import { NoLeave, type CoachLeaveChecker } from '../assignments/assignment.service.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { CenterRepository } from '../centers/center.repository.js';
import type { DomainEventRepository } from '../events/domain-event.repository.js';
import type { ProgramRepository } from '../programs/program.repository.js';
import { batchCoachSlots, fillBatchCoaches, releaseBatchCoach, type BatchCoachRepos } from './batch-coaches.js';
import { NoEnrolmentListener, type EnrolmentCalendarListener } from './enrolment-listener.js';
import type { BatchFilter, BatchRepository } from './batch.repository.js';
import { defaultBatchName, matchesRule, normaliseBatchShape } from './calendar.js';
import type { HolidayRepository } from './holiday.repository.js';
import type { BatchRecord, BatchRosterItem, BatchView, SessionRecord } from './scheduling.types.js';
import type { SessionDependencies } from './session-dependencies.js';
import type { SessionGenerator } from './session-generator.js';
import type { SessionRepository } from './session.repository.js';

export type BatchRepos = {
  batches: BatchRepository;
  classSessions: SessionRepository;
  holidays: HolidayRepository;
  events: DomainEventRepository;
  audit: AuditRepository;
  centers: Pick<CenterRepository, 'findById'>;
  programs: Pick<ProgramRepository, 'findById'>;
} & Omit<BatchCoachRepos, 'classSessions'>;

export interface CreateBatchInput {
  programId: string;
  centerId: string;
  name?: string | undefined;
  daysOfWeek: number[];
  startTime: string;
  endTime: string;
  capacity: number;
  validFrom: string;
  validTo: string | null;
  description?: string | null | undefined;
  ageLabel?: string | null | undefined;
  level?: string | null | undefined;
  /** Regular coaches (COACH_1 / COACH_2): every upcoming class of the batch gets them. */
  defaultCoachId?: string | null | undefined;
  defaultCoach2Id?: string | null | undefined;
  /** Coach-to-kid ratio 1 : kidsPerCoach. */
  kidsPerCoach?: number | null | undefined;
  /** Classes per term; null = the program's default. */
  sessionsPerTerm?: number | null | undefined;
}

export type UpdateBatchInput = Partial<CreateBatchInput> & { status?: 'ACTIVE' | 'PAUSED' | undefined };

/** The optional descriptive fields that were sent. */
const details = (input: Pick<CreateBatchInput, 'description' | 'ageLabel' | 'level' | 'kidsPerCoach' | 'sessionsPerTerm'>) => ({
  ...(input.description !== undefined ? { description: input.description } : {}),
  ...(input.ageLabel !== undefined ? { ageLabel: input.ageLabel } : {}),
  ...(input.level !== undefined ? { level: input.level } : {}),
  ...(input.kidsPerCoach !== undefined ? { kidsPerCoach: input.kidsPerCoach } : {}),
  ...(input.sessionsPerTerm !== undefined ? { sessionsPerTerm: input.sessionsPerTerm } : {}),
});

/** How far ahead coach changes reach: past every class the generator has created. */
const COACH_REACH_DAYS = 400;
const COACH_CHANGED_REASON = 'Batch regular coach changed';
const isAssignableCoach = (c: { status: string; roles: readonly string[] }) => c.status === 'ACTIVE' && (c.roles.includes('COACH') || c.roles.includes('SUPER_COACH'));

const NO_LISTENER = new NoEnrolmentListener();
const SCHEDULE_CHANGED_REASON = 'Batch schedule changed';

/** Batches (CLS-02): create, edit, close. Plan S-01 … S-09 and S-30 … S-34. */
export class BatchService {
  constructor(
    private readonly deps: {
      uow: UnitOfWork<BatchRepos>;
      generator: SessionGenerator;
      dependencies: SessionDependencies;
      clock: Clock;
      enrolments?: EnrolmentCalendarListener;
      /** BR-24: a regular coach on leave is not put on that day's classes. */
      leave?: CoachLeaveChecker;
    },
  ) {}

  private get leave(): CoachLeaveChecker {
    return this.deps.leave ?? new NoLeave();
  }

  private get listener(): EnrolmentCalendarListener {
    return this.deps.enrolments ?? NO_LISTENER;
  }

  list(filter: Omit<BatchFilter, 'today'>): Promise<Page<BatchView>> {
    return this.deps.uow.repos.batches.list({ ...filter, today: todayIst(this.deps.clock.now()) });
  }

  async get(id: string): Promise<BatchView> {
    const batch = await this.deps.uow.repos.batches.findViewById(id, todayIst(this.deps.clock.now()));
    if (!batch) throw new NotFoundError('Batch', id);
    return batch;
  }

  /** The kids holding a seat in the batch now or later. */
  async roster(id: string): Promise<BatchRosterItem[]> {
    const { batches } = this.deps.uow.repos;
    if (!(await batches.findById(id))) throw new NotFoundError('Batch', id);
    return batches.roster(id, todayIst(this.deps.clock.now()));
  }

  async waitlist(id: string) {
    const { batches } = this.deps.uow.repos;
    if (!(await batches.findById(id))) throw new NotFoundError('Batch', id);
    return batches.waitlist(id);
  }

  /** A kid waits only for a seat that does not exist yet: not while already holding one in this batch. */
  addToWaitlist(actor: ActorContext, id: string, childId: string): Promise<void> {
    return this.deps.uow.run(async (repos) => {
      await this.requireOpenBatch(repos.batches, id);
      const roster = await repos.batches.roster(id, todayIst(this.deps.clock.now()));
      if (roster.some((r) => r.kidId === childId)) throw new ConflictError('This kid is already enrolled in the batch.');
      if (!(await repos.batches.kidExists(childId))) throw new NotFoundError('Kid', childId);
      await repos.batches.addToWaitlist(id, childId, actor.userId);
      await repos.audit.append(auditFrom(actor, { action: 'batch.waitlist_add', entityType: 'batch', entityId: id, after: { childId } }));
    });
  }

  removeFromWaitlist(actor: ActorContext, id: string, childId: string): Promise<void> {
    return this.deps.uow.run(async (repos) => {
      if (!(await repos.batches.removeFromWaitlist(id, childId))) throw new NotFoundError('Waiting list entry', childId);
      await repos.audit.append(auditFrom(actor, { action: 'batch.waitlist_remove', entityType: 'batch', entityId: id, before: { childId } }));
    });
  }

  async create(actor: ActorContext, input: CreateBatchInput): Promise<{ batch: BatchView; generatedSessions: number }> {
    const shape = normaliseBatchShape(input); // S-01..S-04: always rejects through the promise, never throws synchronously
    return this.deps.uow.run(async (repos) => {
      const { batches, audit } = repos;
      const [program, center] = await this.requireActiveParents(repos, input.programId, input.centerId);
      const coaches = await this.checkCoaches(repos, input.defaultCoachId ?? null, input.defaultCoach2Id ?? null);

      const name = input.name?.trim() || defaultBatchName(program.name, shape.daysOfWeek, shape.startTime); // S-06
      if (await batches.nameTaken(input.centerId, name)) throw new ConflictError(`A batch named “${name}” already exists at ${center.name}. Choose a different name.`);

      const created = await batches.create(
        { ...shape, ...details(input), ...coaches, coachesSetBy: coaches.defaultCoachId ? actor.userId : null, programId: input.programId, centerId: input.centerId, name },
        actor.userId,
      );
      const generatedSessions = await this.deps.generator.generate(repos, created, { skipPast: true });
      const batch = (await batches.findViewById(created.id, todayIst(this.deps.clock.now())))!;
      await audit.append(auditFrom(actor, { action: 'batch.create', entityType: 'batch', entityId: created.id, after: { ...created, generatedSessions } }));
      return { batch, generatedSessions };
    });
  }

  update(
    actor: ActorContext,
    id: string,
    input: UpdateBatchInput,
    change: ConfirmedChange,
  ): Promise<{ batch: BatchView; removedSessions: number; addedSessions: number }> {
    return this.deps.uow.run(async (repos) => {
      const { batches, classSessions, events, audit } = repos;
      const before = await this.requireOpenBatch(batches, id);

      if ((input.centerId && input.centerId !== before.centerId) || (input.programId && input.programId !== before.programId)) {
        throw new BusinessRuleError('BATCH_IDENTITY_LOCKED', 'A batch cannot move to another centre or program. Close it and create a new batch instead.');
      }

      const shape = normaliseBatchShape({
        daysOfWeek: input.daysOfWeek ?? before.daysOfWeek,
        startTime: input.startTime ?? before.startTime,
        endTime: input.endTime ?? before.endTime,
        capacity: input.capacity ?? before.capacity,
        validFrom: input.validFrom ?? before.validFrom,
        validTo: input.validTo !== undefined ? input.validTo : before.validTo,
      });
      const days = (a: number[], b: number[]) => a.length === b.length && a.every((d, i) => d === b[i]);
      const timeChanged = shape.startTime !== before.startTime || shape.endTime !== before.endTime;
      const daysChanged = !days(shape.daysOfWeek, before.daysOfWeek);
      const scheduleChanged = timeChanged || daysChanged || shape.validFrom !== before.validFrom || shape.validTo !== before.validTo;

      const coachesSent = input.defaultCoachId !== undefined || input.defaultCoach2Id !== undefined;
      const coaches = coachesSent
        ? await this.checkCoaches(
            repos,
            input.defaultCoachId !== undefined ? input.defaultCoachId : before.defaultCoachId,
            input.defaultCoach2Id !== undefined ? input.defaultCoach2Id : before.defaultCoach2Id,
          )
        : null;
      const coachesChanged = coaches !== null && (coaches.defaultCoachId !== before.defaultCoachId || coaches.defaultCoach2Id !== before.defaultCoach2Id);

      const name = await this.nameAfterEdit(repos, before, input.name, shape, daysChanged || timeChanged);
      if (name.toLowerCase() !== before.name.toLowerCase() && (await batches.nameTaken(before.centerId, name, id))) {
        throw new ConflictError(`A batch named “${name}” already exists at this centre. Choose a different name.`);
      }

      const after = await batches.update(id, {
        ...shape, ...details(input), name, ...(input.status ? { status: input.status } : {}),
        ...(coachesChanged ? { ...coaches, coachesSetBy: actor.userId } : {}),
      });
      let removedSessions = 0;
      let addedSessions = 0;

      const now = this.deps.clock.now();
      const today = todayIst(now);
      const reach = { from: today, to: addDays(today, COACH_REACH_DAYS) };
      if (coachesChanged) {
        // Classes still held by a regular coach who is no longer regular lose them; the new ones are filled below.
        const was = new Map(batchCoachSlots(before).map((s) => [s.role, s.coachId]));
        const is = new Map(batchCoachSlots(after).map((s) => [s.role, s.coachId]));
        for (const [role, coachId] of was) {
          if (is.get(role) !== coachId) await releaseBatchCoach(repos, id, { coachId, role }, reach, now, { by: actor.userId, reason: `${COACH_CHANGED_REASON}: ${change.reason}` });
        }
      }

      if (scheduleChanged) {
        const open = await classSessions.futureRegularOpen(id, today); // S-30
        const beforeDates = new Set(open.map((s) => s.sessionDate));

        const stale = open.filter((s) => !matchesRule(after, s.sessionDate));
        const keep = open.filter((s) => matchesRule(after, s.sessionDate));
        if (timeChanged) {
          for (const s of keep) await classSessions.updateTimes(s.id, istDateTimeToUtc(s.sessionDate, after.startTime), istDateTimeToUtc(s.sessionDate, after.endTime)); // S-31
        }
        await this.removeOrCancel(repos, stale, actor); // S-32

        await batches.setGeneratedThrough(id, today); // S-33
        await this.deps.generator.generate(repos, { ...after, generatedThrough: today }, { skipPast: false });

        await this.listener.batchCalendarChanged(repos, actor, id); // K-33: refuses when a kid could no longer finish
        const afterDates = new Set((await classSessions.futureRegularOpen(id, today)).map((s) => s.sessionDate));
        const removedDates = [...beforeDates].filter((d) => !afterDates.has(d)).sort();
        const addedDates = [...afterDates].filter((d) => !beforeDates.has(d)).sort();
        removedSessions = removedDates.length;
        addedSessions = addedDates.length;
        if (removedDates.length > 0 || addedDates.length > 0 || timeChanged) {
          await events.append('BATCH_SCHEDULE_CHANGED', { batchId: id, removedDates, addedDates, timeChanged }); // S-34
        }
      }

      if (coachesChanged || after.status === 'ACTIVE') await fillBatchCoaches(repos, this.leave, after, reach, now);

      await audit.append(
        auditFrom(actor, { action: 'batch.update', entityType: 'batch', entityId: id, before, after: { ...after, removedSessions, addedSessions }, reason: change.reason }),
      );
      return { batch: (await batches.findViewById(id, todayIst(this.deps.clock.now())))!, removedSessions, addedSessions };
    });
  }

  close(actor: ActorContext, id: string, change: ConfirmedChange): Promise<BatchView> {
    return this.deps.uow.run(async (repos) => {
      const { batches, classSessions, audit } = repos;
      const before = await this.requireOpenBatch(batches, id);
      const today = todayIst(this.deps.clock.now());
      await this.listener.assertBatchCanClose(repos, id); // K-34

      await this.removeOrCancel(repos, await classSessions.futureRegularOpen(id, today), actor); // S-08 via S-30
      await batches.close(id, this.deps.clock.now());
      await audit.append(auditFrom(actor, { action: 'batch.close', entityType: 'batch', entityId: id, before, reason: change.reason }));
      return (await batches.findViewById(id, today))!;
    });
  }

  /**
   * S-06 follow-up: a name the system generated ("Program · Tue/Thu 16:00") must not go stale when days or time change.
   * A name the admin typed is kept; resending the current name is not a rename.
   */
  private async nameAfterEdit(
    repos: BatchRepos,
    before: BatchRecord,
    requested: string | undefined,
    shape: { daysOfWeek: number[]; startTime: string },
    daysOrTimeChanged: boolean,
  ): Promise<string> {
    const typed = requested?.trim();
    if (typed && typed !== before.name) return typed;
    if (!daysOrTimeChanged) return before.name;
    const program = await repos.programs.findById(before.programId);
    const wasGenerated = program !== null && before.name === defaultBatchName(program.name, before.daysOfWeek, before.startTime);
    return wasGenerated ? defaultBatchName(program.name, shape.daysOfWeek, shape.startTime) : before.name;
  }

  /** S-32: delete sessions nobody depends on; cancel the ones that carry data. */
  private async removeOrCancel(repos: BatchRepos, sessions: SessionRecord[], actor: ActorContext): Promise<void> {
    if (sessions.length === 0) return;
    const ids = sessions.map((s) => s.id);
    const withData = await this.deps.dependencies.hasDependents(ids);
    await repos.classSessions.deleteMany(ids.filter((id) => !withData.has(id)));
    await repos.classSessions.cancelMany([...withData], { reason: SCHEDULE_CHANGED_REASON, at: this.deps.clock.now(), by: actor.userId, compCreditGranted: false });
  }

  private async requireOpenBatch(batches: BatchRepository, id: string): Promise<BatchRecord> {
    const batch = await batches.findById(id);
    if (!batch) throw new NotFoundError('Batch', id);
    if (batch.status === 'CLOSED') throw new BusinessRuleError('BATCH_CLOSED', 'This batch is closed and can no longer be changed.'); // S-08
    return batch;
  }

  /** Regular coaches: Coach 2 needs a Coach 1, they differ, and each is an active coach. */
  private async checkCoaches(repos: BatchRepos, coach1: string | null, coach2: string | null) {
    const problems: { path: string; message: string }[] = [];
    if (coach2 && !coach1) problems.push({ path: 'defaultCoachId', message: 'Choose Coach 1 before Coach 2' });
    if (coach1 && coach2 && coach1 === coach2) problems.push({ path: 'defaultCoach2Id', message: 'Coach 2 must be a different coach' });
    for (const [path, id] of [['defaultCoachId', coach1], ['defaultCoach2Id', coach2]] as const) {
      if (!id || !repos.coaches) continue;
      const coach = await repos.coaches.findById(id);
      if (!coach || !isAssignableCoach(coach)) problems.push({ path, message: 'Choose an active coach' });
    }
    if (problems.length > 0) throw new ValidationError('Please fix the highlighted fields', problems);
    return { defaultCoachId: coach1, defaultCoach2Id: coach2 };
  }

  /** S-05: both must exist and be ACTIVE. */
  private async requireActiveParents(repos: BatchRepos, programId: string, centerId: string) {
    const [program, center] = await Promise.all([repos.programs.findById(programId), repos.centers.findById(centerId)]);
    const problems: { path: string; message: string }[] = [];
    if (!program || program.status !== 'ACTIVE') problems.push({ path: 'programId', message: 'Choose an active program' });
    if (!center || center.status !== 'ACTIVE') problems.push({ path: 'centerId', message: 'Choose an active centre' });
    if (problems.length > 0) throw new ValidationError('Please fix the highlighted fields', problems);
    return [program!, center!] as const;
  }
}
