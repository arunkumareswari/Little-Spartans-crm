import type { Clock } from '../../core/context.js';
import { NoLeave, type CoachLeaveChecker } from '../assignments/assignment.service.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { todayIst } from '../../lib/time-ist.js';
import { fillBatchCoaches, type BatchCoachRepos } from './batch-coaches.js';
import type { BatchRepository } from './batch.repository.js';
import { coveringHoliday, generationWindow, occurrences } from './calendar.js';
import type { HolidayRepository } from './holiday.repository.js';
import type { SessionRepository } from './session.repository.js';
import type { BatchRecord, NewSession } from './scheduling.types.js';

export type GeneratorRepos = {
  batches: Pick<BatchRepository, 'listActive' | 'setGeneratedThrough'>;
  classSessions: Pick<SessionRepository, 'createMany' | 'list'>;
  holidays: Pick<HolidayRepository, 'overlapping'>;
} & Omit<BatchCoachRepos, 'classSessions'>;

/** Turns batch rules into dated sessions (plan S-20 … S-26). Safe to run repeatedly. */
export class SessionGenerator {
  constructor(
    private readonly clock: Clock,
    /** BR-24: a regular coach on leave is not put on that day's classes. */
    private readonly leave: CoachLeaveChecker = new NoLeave(),
  ) {}

  /**
   * Generates the missing sessions for one batch inside the caller's transaction.
   * `skipPast`: on batch creation, occurrences that already started are not created (S-22).
   * Returns the number of sessions created.
   */
  async generate(repos: GeneratorRepos, batch: BatchRecord, options: { skipPast: boolean }): Promise<number> {
    if (batch.status !== 'ACTIVE') return 0; // S-25
    const now = this.clock.now();
    const window = generationWindow(batch, todayIst(now));
    if (!window) return 0;

    const holidays = await repos.holidays.overlapping(window);
    const rows: NewSession[] = occurrences(batch, window, options.skipPast ? now : null).map((o) => {
      const holiday = coveringHoliday(holidays, { date: o.date, batchId: batch.id, centerId: batch.centerId }); // S-23
      return {
        batchId: batch.id, origin: 'REGULAR', occurrenceDate: o.date, sessionDate: o.date, startAt: o.startAt, endAt: o.endAt,
        status: holiday ? 'HOLIDAY' : 'SCHEDULED', holidayId: holiday?.id ?? null,
      };
    });

    const created = await repos.classSessions.createMany(rows); // S-24: duplicates are skipped by the unique key
    await repos.batches.setGeneratedThrough(batch.id, window.to);
    await fillBatchCoaches(repos, this.leave, batch, window, now); // the new classes get the batch's regular coaches
    return created;
  }

  /** S-26: the daily job. One transaction per batch so a problem in one batch cannot block the others. */
  async extendAll(uow: UnitOfWork<GeneratorRepos>): Promise<{ batches: number; created: number }> {
    const batches = await uow.repos.batches.listActive();
    let created = 0;
    for (const batch of batches) {
      created += await uow.run((repos) => this.generate(repos, batch, { skipPast: false }));
    }
    return { batches: batches.length, created };
  }
}
