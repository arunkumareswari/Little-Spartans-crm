import type { CoachLeaveChecker } from '../assignments/assignment.service.js';
import type { AssignmentRepository } from '../assignments/assignment.repository.js';
import type { AssignmentRole } from '../assignments/assignment.types.js';
import type { CoachRepository } from '../coaches/coach.repository.js';
import type { DateWindow } from './calendar.js';
import type { SessionRepository } from './session.repository.js';
import type { BatchRecord } from './scheduling.types.js';

/** What filling a batch's classes with its regular coaches needs. Fakes in unit tests may leave these out. */
export type BatchCoachRepos = {
  classSessions: Pick<SessionRepository, 'list'>;
  assignments?: Pick<AssignmentRepository, 'liveForSessions' | 'clashes' | 'createMany' | 'remove' | 'mayAssign'>;
  coaches?: Pick<CoachRepository, 'findById'>;
  locks?: { coaches(ids: string[]): Promise<void> };
};

export type BatchCoachFields = Pick<BatchRecord, 'id' | 'defaultCoachId' | 'defaultCoach2Id' | 'coachesSetBy'>;

const isOpen = (s: { status: string; startAt: Date }, now: Date) => s.status === 'SCHEDULED' && s.startAt > now;

/** The batch's regular coaches with the slot each one fills. */
export function batchCoachSlots(batch: Pick<BatchRecord, 'defaultCoachId' | 'defaultCoach2Id'>): Array<{ coachId: string; role: AssignmentRole }> {
  const slots: Array<{ coachId: string; role: AssignmentRole }> = [];
  if (batch.defaultCoachId) slots.push({ coachId: batch.defaultCoachId, role: 'COACH_1' });
  if (batch.defaultCoach2Id) slots.push({ coachId: batch.defaultCoach2Id, role: 'COACH_2' });
  return slots;
}

/**
 * Gives the batch's upcoming scheduled classes in `window` its regular coaches.
 * A class whose slot is already filled keeps its coach (a replacement stays). A day the coach is on leave,
 * or a class that clashes with another of the coach's classes, is left without that coach for the admin to cover.
 * An inactive coach gets nothing.
 */
export async function fillBatchCoaches(
  repos: BatchCoachRepos,
  leave: CoachLeaveChecker,
  batch: BatchCoachFields,
  window: DateWindow,
  now: Date,
): Promise<{ assigned: number; missed: number }> {
  const result = { assigned: 0, missed: 0 };
  const slots = batchCoachSlots(batch);
  const { assignments } = repos;
  if (slots.length === 0 || !assignments || !batch.coachesSetBy) return result;
  // The assigner is recorded on every assignment; one who lost the Admin / Super Coach role cannot assign any more.
  if (!(await assignments.mayAssign(batch.coachesSetBy))) return result;

  const sessions = (await repos.classSessions.list({ from: window.from, to: window.to, batchId: batch.id })).filter((s) => isOpen(s, now));
  if (sessions.length === 0) return result;
  const live = (await assignments.liveForSessions(sessions.map((s) => s.id))).map((a) => ({ sessionId: a.sessionId, coachId: a.coachId, role: a.role }));

  for (const { coachId, role } of slots) {
    const todo = sessions.filter((s) => !live.some((l) => l.sessionId === s.id && (l.role === role || l.coachId === coachId)));
    if (todo.length === 0) continue;

    const coach = repos.coaches ? await repos.coaches.findById(coachId) : null;
    if (repos.coaches && (!coach || coach.status !== 'ACTIVE')) {
      result.missed += todo.length;
      continue;
    }

    const leaveDays = new Set(await leave.onLeave(coachId, [...new Set(todo.map((s) => s.sessionDate))]));
    let free = todo.filter((s) => !leaveDays.has(s.sessionDate));
    if (repos.locks) await repos.locks.coaches([coachId]); // CC-01: clash check and insert under the coach lock
    const clashing = new Set((await assignments.clashes(coachId, free.map((s) => ({ sessionId: s.id, startAt: s.startAt, endAt: s.endAt })))).map((c) => c.sessionId));
    free = free.filter((s) => !clashing.has(s.id));

    if (free.length > 0) {
      await assignments.createMany(free.map((s) => ({ sessionId: s.id, coachId, role, assignedBy: batch.coachesSetBy! })));
      live.push(...free.map((s) => ({ sessionId: s.id, coachId, role })));
    }
    result.assigned += free.length;
    result.missed += todo.length - free.length;
  }
  return result;
}

/**
 * The regular coach of a slot changed: the upcoming classes where the old regular coach still holds that slot
 * lose them (a class someone covered by hand keeps its cover). Returns how many assignments ended.
 */
export async function releaseBatchCoach(
  repos: BatchCoachRepos,
  batchId: string,
  old: { coachId: string; role: AssignmentRole },
  window: DateWindow,
  now: Date,
  details: { by: string; reason: string },
): Promise<number> {
  const { assignments } = repos;
  if (!assignments) return 0;
  const sessions = (await repos.classSessions.list({ from: window.from, to: window.to, batchId })).filter((s) => isOpen(s, now));
  if (sessions.length === 0) return 0;
  const ids = (await assignments.liveForSessions(sessions.map((s) => s.id)))
    .filter((a) => a.coachId === old.coachId && a.role === old.role)
    .map((a) => a.id);
  if (ids.length > 0) await assignments.remove(ids, { at: now, by: details.by, reason: details.reason });
  return ids.length;
}
