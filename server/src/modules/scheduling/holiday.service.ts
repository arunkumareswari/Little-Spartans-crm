import { NoEnrolmentListener, type EnrolmentCalendarListener } from './enrolment-listener.js';
import type { ActorContext, Clock } from '../../core/context.js';
import { NotFoundError, ValidationError } from '../../core/errors.js';
import type { ConfirmedChange } from '../../core/pagination.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { daysBetween, isoToDate, todayIst } from '../../lib/time-ist.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { CenterRepository } from '../centers/center.repository.js';
import type { DomainEventRepository } from '../events/domain-event.repository.js';
import type { BatchRepository } from './batch.repository.js';
import { coveringHoliday, type FieldProblem } from './calendar.js';
import type { HolidayRepository } from './holiday.repository.js';
import type { HolidayReason, HolidayRecord, HolidayScope } from './scheduling.types.js';
import type { SessionService } from './session.service.js';
import type { SessionRepository } from './session.repository.js';

export type HolidayRepos = {
  holidays: HolidayRepository;
  classSessions: SessionRepository;
  events: DomainEventRepository;
  audit: AuditRepository;
  batches: Pick<BatchRepository, 'findById'>;
  centers: Pick<CenterRepository, 'findById'>;
};

export interface DeclareHolidayInput {
  category?: string | null | undefined;
  scope: HolidayScope;
  centerId?: string | null | undefined;
  batchId?: string | null | undefined;
  dateFrom: string;
  dateTo: string;
  reason: HolidayReason;
  note?: string | null | undefined;
  dryRun?: boolean | undefined;
  /** Classes of these days that are held on another day instead of being added at the end (S-47). */
  moves?: HolidayMove[] | undefined;
}

export interface HolidayMove {
  sessionId: string;
  date: string;
  startTime: string;
}

export type DeclareHolidayResult =
  | { dryRun: true; affectedSessions: number; byCenter: { centerId: string; centerName: string; count: number }[] }
  | { dryRun: false; holiday: HolidayRecord; affectedSessions: number; movedSessions: number };

export const MAX_HOLIDAY_DAYS = 92;
export const MAX_NOTE_LENGTH = 200;

/** Holiday calendar (MSG-02): public and rain holidays by scope. Plan S-40 … S-46. */
const NO_LISTENER = new NoEnrolmentListener();

export class HolidayService {
  constructor(private readonly deps: { uow: UnitOfWork<HolidayRepos>; clock: Clock; enrolments?: EnrolmentCalendarListener; sessions?: Pick<SessionService, 'rescheduleIn' | 'restoreIn'> }) {}

  private get listener(): EnrolmentCalendarListener {
    return this.deps.enrolments ?? NO_LISTENER;
  }

  list(range: { from: string; to: string }): Promise<HolidayRecord[]> {
    return this.deps.uow.repos.holidays.overlapping(range);
  }

  declare(actor: ActorContext, input: DeclareHolidayInput): Promise<DeclareHolidayResult> {
    return this.deps.uow.run(async (repos) => {
      await this.validate(repos, input);
      const { holidays, classSessions, events, audit } = repos;

      const scope = { centerId: input.scope === 'CENTER' ? input.centerId : null, batchId: input.scope === 'BATCH' ? input.batchId : null };
      const affected = await classSessions.scheduledInRange({ from: input.dateFrom, to: input.dateTo }, scope); // S-42: SCHEDULED only

      if (input.dryRun) {
        // S-43: report, write nothing.
        const counts = new Map<string, number>();
        for (const s of affected) counts.set(s.centerId, (counts.get(s.centerId) ?? 0) + 1);
        const byCenter = await Promise.all(
          [...counts].map(async ([centerId, count]) => ({ centerId, centerName: (await repos.centers.findById(centerId))?.name ?? centerId, count })),
        );
        return { dryRun: true, affectedSessions: affected.length, byCenter: byCenter.sort((a, b) => a.centerName.localeCompare(b.centerName)) };
      }

      const holiday = await holidays.create(
        {
          scope: input.scope, centerId: scope.centerId ?? null, batchId: scope.batchId ?? null,
          dateFrom: input.dateFrom, dateTo: input.dateTo, reason: input.reason, note: input.note?.trim() || null, category: input.category?.trim() || null,
        },
        actor.userId,
      );
      // S-47: the moved classes leave these days first; the holiday already exists, so none can move onto it.
      const moves = input.moves ?? [];
      const ids = new Set(affected.map((s) => s.id));
      if (moves.some((m) => !ids.delete(m.sessionId))) throw new ValidationError('Please fix the highlighted fields', [{ path: 'moves', message: 'One of the classes to move is not on these days. Reload and try again.' }]);
      const reason = `Holiday: ${input.note?.trim() || input.dateFrom}`;
      for (const m of moves) await this.deps.sessions!.rescheduleIn(repos, actor, m.sessionId, { confirm: true, reason }, { date: m.date, startTime: m.startTime });
      await classSessions.tagHoliday(moves.map((m) => m.sessionId), holiday.id); // removing the holiday brings them back
      const sessionIds = [...ids];
      await classSessions.setHoliday(sessionIds, holiday.id);
      await events.append('HOLIDAY_DECLARED', { holidayId: holiday.id, sessionIds }); // S-45
      await this.listener.scopeCalendarChanged(repos, actor, scope); // K-33
      await audit.append(auditFrom(actor, { action: 'holiday.declare', entityType: 'holiday', entityId: holiday.id, after: { ...holiday, affectedSessions: sessionIds.length, movedSessions: moves.length } }));
      return { dryRun: false, holiday, affectedSessions: sessionIds.length, movedSessions: moves.length };
    });
  }

  remove(actor: ActorContext, id: string, change: ConfirmedChange): Promise<void> {
    return this.deps.uow.run(async (repos) => {
      const { holidays, classSessions, events, audit } = repos;
      const holiday = await holidays.findById(id);
      if (!holiday) throw new NotFoundError('Holiday', id);
      const today = todayIst(this.deps.clock.now());

      const sessions = await classSessions.withHoliday(id, today); // S-44: from today on; the past stays as it was
      await holidays.softDelete(id, this.deps.clock.now());

      // After the soft delete, `overlapping` only returns the other holidays that may still cover these sessions.
      const others = await holidays.overlapping({ from: holiday.dateFrom, to: holiday.dateTo });
      const repoint = new Map<string, string[]>();
      const restore: string[] = [];
      for (const s of sessions) {
        const cover = coveringHoliday(others, { date: s.sessionDate, batchId: s.batchId, centerId: s.centerId });
        if (cover) repoint.set(cover.id, [...(repoint.get(cover.id) ?? []), s.id]);
        else restore.push(s.id);
      }
      for (const [holidayId, ids] of repoint) await classSessions.setHoliday(ids, holidayId);
      await classSessions.clearHoliday(restore);

      for (const s of await classSessions.movedByHoliday(id)) {
        if (coveringHoliday(others, { date: s.sessionDate, batchId: s.batchId, centerId: s.centerId })) continue; // still a holiday: keep the new date
        await this.deps.sessions?.restoreIn(repos, actor, s.id, change);
      }

      await this.listener.scopeCalendarChanged(repos, actor, { batchId: holiday.batchId, centerId: holiday.centerId }); // K-33
      await events.append('HOLIDAY_REMOVED', { holidayId: id, sessionIds: sessions.map((s) => s.id) }); // S-45
      await audit.append(auditFrom(actor, { action: 'holiday.remove', entityType: 'holiday', entityId: id, before: holiday, reason: change.reason }));
    });
  }

  /** S-41 plus scope/target consistency. */
  private async validate(repos: HolidayRepos, input: DeclareHolidayInput): Promise<void> {
    const problems: FieldProblem[] = [];
    const today = todayIst(this.deps.clock.now());
    const validIso = (iso: string) => {
      try {
        isoToDate(iso);
        return true;
      } catch {
        return false;
      }
    };

    const fromOk = validIso(input.dateFrom);
    const toOk = validIso(input.dateTo);
    if (!fromOk) problems.push({ path: 'dateFrom', message: 'Enter a valid start date' });
    else if (input.dateFrom < today) problems.push({ path: 'dateFrom', message: 'A holiday cannot start in the past. Cancel the session instead.' });
    if (!toOk) problems.push({ path: 'dateTo', message: 'Enter a valid end date' });
    else if (fromOk && input.dateTo < input.dateFrom) problems.push({ path: 'dateTo', message: 'The end date cannot be before the start date' });
    else if (fromOk && daysBetween(input.dateFrom, input.dateTo) + 1 > MAX_HOLIDAY_DAYS) {
      problems.push({ path: 'dateTo', message: `A holiday can last at most ${MAX_HOLIDAY_DAYS} days` });
    }
    if (input.note && input.note.length > MAX_NOTE_LENGTH) problems.push({ path: 'note', message: `Keep the note within ${MAX_NOTE_LENGTH} characters` });

    if (input.scope === 'GLOBAL' && (input.centerId || input.batchId)) problems.push({ path: 'scope', message: 'An all-centres holiday cannot name a centre or batch' });
    if (input.scope === 'CENTER') {
      if (input.batchId) problems.push({ path: 'batchId', message: 'A centre holiday cannot name a batch' });
      if (!input.centerId || !(await repos.centers.findById(input.centerId))) problems.push({ path: 'centerId', message: 'Choose a centre' });
    }
    if (input.scope === 'BATCH') {
      if (input.centerId) problems.push({ path: 'centerId', message: 'A batch holiday cannot name a centre' });
      const batch = input.batchId ? await repos.batches.findById(input.batchId) : null;
      if (!batch || batch.status === 'CLOSED') problems.push({ path: 'batchId', message: 'Choose an open batch' });
    }

    if (problems.length > 0) throw new ValidationError('Please fix the highlighted fields', problems);
  }
}
