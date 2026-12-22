import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, ForbiddenError, NotFoundError, ValidationError } from '../../core/errors.js';
import type { ConfirmedChange } from '../../core/pagination.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import { daysBetween, isoWeekday } from '../../lib/time-ist.js';
import { auditFrom } from '../audit/audit.repository.js';
import type { CoachRepository } from '../coaches/coach.repository.js';
import type { CoachRecord } from '../coaches/coach.types.js';
import type { SessionMoveListener } from '../scheduling/enrolment-listener.js';
import type { SessionWithCentre } from '../scheduling/scheduling.types.js';
import { SLOT_ROLES, type AssignmentFilter, type LeaveGap, type AssignmentRole, type AssignmentView, type Clash, type Replacement, type TimeSlot } from './assignment.types.js';

export type AssignmentRepos = Pick<Repositories, 'locks' | 'assignments' | 'classSessions' | 'coaches' | 'audit' | 'events'>;

/** BR-24: coaches on approved leave are not selectable. The leave module plugs in here; until then nobody is on leave. */
export interface CoachLeaveChecker {
  /** The dates (IST, yyyy-mm-dd) of `dates` on which the coach is on approved leave. */
  onLeave(coachId: string, dates: string[]): Promise<string[]>;
}
export class NoLeave implements CoachLeaveChecker {
  async onLeave(): Promise<string[]> {
    return [];
  }
}

export type AssignViewer = { all: true } | { all: false; coachId: string };

export interface AssignInput {
  coachId: string;
  role: AssignmentRole;
  /** Either explicit sessions, or a batch with a date range (optionally only some weekdays, ISO 1..7). */
  sessionIds?: string[] | undefined;
  batchId?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  weekdays?: number[] | undefined;
}

export interface AssignResult {
  created: number;
  /** The coach was already on the session. */
  alreadyAssigned: number;
  /** Batch range only: sessions that are past, cancelled or on a holiday. */
  skipped: number;
}

interface CoachLoad {
  coachId: string;
  code: string;
  name: string;
  sessions: number;
  batches: Map<string, { id: string; name: string; center: string }>;
  next: { sessionId: string; batchName: string; center: string; startAt: Date }[];
}

const MAX_RANGE_DAYS = 62;
const MAX_SESSIONS = 100;

const istTime = (d: Date) => d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

/**
 * Coach assignments (CLS-04, SESS-05, BR-23, BR-24, BR-27). Only a Super Coach writes; admin and coaches read.
 * A-01 live sessions only · A-02 active coach · A-03 no double booking · A-04 one coach per COACH_n slot · A-05 changes are audited.
 */
export class AssignmentService implements SessionMoveListener {
  constructor(private readonly deps: { uow: UnitOfWork<AssignmentRepos>; clock: Clock; leave?: CoachLeaveChecker }) {}

  private get leave(): CoachLeaveChecker {
    return this.deps.leave ?? new NoLeave();
  }

  /** Who is asking: a coach only ever sees their own assignments (BR-26 scope). */
  async viewerOf(actor: ActorContext): Promise<AssignViewer> {
    if (actor.role === 'PARENT') throw new ForbiddenError(); // parents see their own child's session on their own pages, never who coaches elsewhere
    if (actor.role !== 'COACH') return { all: true };
    const coach = await this.deps.uow.repos.coaches.findByUserId(actor.userId);
    if (!coach) throw new ForbiddenError();
    return { all: false, coachId: coach.id };
  }

  /** Active: the replacement is still due to take the class. Completed: they kept a class that is over. Changed: no longer on it. */
  async replacements(viewer: AssignViewer): Promise<Array<Replacement & { status: 'ACTIVE' | 'COMPLETED' | 'CHANGED' }>> {
    const now = this.deps.clock.now();
    const rows = await this.deps.uow.repos.assignments.replacements(viewer.all ? undefined : viewer.coachId);
    return rows.map((r) => ({
      ...r,
      status: !r.assignmentId || r.sessionStatus === 'CANCELLED' ? 'CHANGED' : r.sessionStatus === 'SCHEDULED' && r.endAt > now ? 'ACTIVE' : 'COMPLETED',
    }));
  }

  async list(viewer: AssignViewer, filter: AssignmentFilter): Promise<AssignmentView[]> {
    this.checkRange(filter.from, filter.to);
    return this.deps.uow.repos.assignments.list({ ...filter, ...(viewer.all ? {} : { coachId: viewer.coachId }) });
  }

  /** LV-07: classes waiting for a replacement because their coach is on approved leave (coaches see none). */
  async leaveGaps(viewer: AssignViewer, from: string, to: string): Promise<LeaveGap[]> {
    this.checkRange(from, to);
    if (!viewer.all) return [];
    const gaps = await this.deps.uow.repos.assignments.leaveGaps(from, to);
    // A leave cancelled after the approval gives the class back to nobody, but it is no longer a leave gap.
    const byCoach = new Map<string, LeaveGap[]>();
    for (const g of gaps) byCoach.set(g.coach.id, [...(byCoach.get(g.coach.id) ?? []), g]);
    const out: LeaveGap[] = [];
    for (const [coachId, list] of byCoach) {
      const away = new Set(await this.leave.onLeave(coachId, [...new Set(list.map((g) => g.sessionDate))]));
      out.push(...list.filter((g) => away.has(g.sessionDate)));
    }
    return out;
  }

  /** The coaches a Super Coach can pick for one session, with who is already busy then. */
  async availability(sessionId: string): Promise<{ items: { coachId: string; code: string; name: string; free: boolean; busyWith: { batchName: string; startAt: Date } | null; onLeave: boolean; role: AssignmentRole | null }[] }> {
    const { classSessions, coaches, assignments } = this.deps.uow.repos;
    const session = await classSessions.findById(sessionId);
    if (!session) throw new NotFoundError('Session', sessionId);
    const page = await coaches.list({ page: 1, limit: 100, status: 'ACTIVE' });
    const live = await assignments.liveForSessions([sessionId]);
    const slot: TimeSlot = { sessionId, startAt: session.startAt, endAt: session.endAt };
    const items = [];
    for (const coach of page.items.filter(isAssignable)) {
      const [clash] = await assignments.clashes(coach.id, [slot]);
      const onLeave = (await this.leave.onLeave(coach.id, [session.sessionDate])).length > 0;
      items.push({
        coachId: coach.id, code: coach.code, name: coach.fullName, free: !clash && !onLeave,
        busyWith: clash ? { batchName: clash.with.batchName, startAt: clash.with.startAt } : null, onLeave,
        role: live.find((l) => l.coachId === coach.id)?.role ?? null,
      });
    }
    return { items };
  }

  /** Coverage per batch and workload per coach over a date range (admin read-only view, Super Coach planning). */
  async summary(range: { from: string; to: string }) {
    this.checkRange(range.from, range.to);
    const { classSessions, assignments } = this.deps.uow.repos;
    const now = this.deps.clock.now();
    const sessions = (await classSessions.list({ ...range, status: 'SCHEDULED' })).filter((s) => s.startAt > now);
    const live = await assignments.list(range);
    const bySession = new Map<string, AssignmentView[]>();
    for (const a of live) bySession.set(a.session.id, [...(bySession.get(a.session.id) ?? []), a]);

    const batches = new Map<string, { batchId: string; name: string; center: string; program: string; sessions: number; covered: number; coaches: Map<string, { coachId: string; name: string; sessions: number }> }>();
    for (const s of sessions) {
      const row = batches.get(s.batch.id) ?? { batchId: s.batch.id, name: s.batch.name, center: s.center.name, program: s.program.name, sessions: 0, covered: 0, coaches: new Map() };
      row.sessions += 1;
      const here = bySession.get(s.id) ?? [];
      if (here.length > 0) row.covered += 1;
      for (const a of here) row.coaches.set(a.coach.id, { coachId: a.coach.id, name: a.coach.name, sessions: (row.coaches.get(a.coach.id)?.sessions ?? 0) + 1 });
      batches.set(s.batch.id, row);
    }

    const coaches = new Map<string, CoachLoad>();
    for (const a of live.filter((x) => x.session.status === 'SCHEDULED' && x.session.startAt > now)) {
      const row: CoachLoad = coaches.get(a.coach.id) ?? { coachId: a.coach.id, code: a.coach.code, name: a.coach.name, sessions: 0, batches: new Map(), next: [] };
      row.sessions += 1;
      row.batches.set(a.session.batch.id, { id: a.session.batch.id, name: a.session.batch.name, center: a.session.center.name });
      if (row.next.length < 3) row.next.push({ sessionId: a.session.id, batchName: a.session.batch.name, center: a.session.center.name, startAt: a.session.startAt });
      coaches.set(a.coach.id, row);
    }

    return {
      batches: [...batches.values()].map((b) => ({ ...b, coaches: [...b.coaches.values()] })),
      coaches: [...coaches.values()].map((c) => ({ ...c, batches: [...c.batches.values()] })),
    };
  }

  /** CLS-04 / UC-20. Atomic: either every session gets the coach or none does. */
  async assign(actor: ActorContext, input: AssignInput): Promise<AssignResult> {
    if (!CAN_ASSIGN.has(actor.role)) throw new ForbiddenError('Only the Admin or a Super Coach can assign coaches');
    return this.deps.uow.run(async ({ locks, assignments, classSessions, coaches, audit, events }) => {
      const coach = await this.requireAssignable(coaches, input.coachId);
      const now = this.deps.clock.now();

      let sessions: SessionWithCentre[];
      let skipped = 0;
      if (input.sessionIds && input.sessionIds.length > 0) {
        const unique = [...new Set(input.sessionIds)];
        if (unique.length > MAX_SESSIONS) throw new ValidationError(`Pick at most ${MAX_SESSIONS} sessions at a time`);
        sessions = [];
        for (const id of unique) {
          const session = await classSessions.findById(id);
          if (!session) throw new NotFoundError('Session', id);
          if (!isOpen(session, now)) throw new BusinessRuleError('SESSION_NOT_ASSIGNABLE', 'Coaches can only be assigned to upcoming sessions that are still scheduled.');
          sessions.push(session);
        }
      } else {
        const { batchId, from, to } = input;
        if (!batchId || !from || !to) throw new ValidationError('Pick sessions, or a batch with a date range');
        this.checkRange(from, to);
        const found = await classSessions.list({ from, to, batchId });
        const weekdays = input.weekdays && input.weekdays.length > 0 ? new Set(input.weekdays) : null;
        const inScope = found.filter((s) => !weekdays || weekdays.has(isoWeekday(s.sessionDate)));
        const open = inScope.filter((s) => isOpen(s, now));
        skipped = inScope.length - open.length;
        if (open.length === 0) throw new BusinessRuleError('NO_SESSIONS_TO_ASSIGN', 'No upcoming scheduled sessions match that batch and date range.');
        sessions = open.map((s) => ({ ...s, centerId: s.center.id }));
      }

      const live = await assignments.liveForSessions(sessions.map((s) => s.id));
      const takenSlots: string[] = [];
      let alreadyAssigned = 0;
      const todo: SessionWithCentre[] = [];
      for (const session of sessions) {
        const here = live.filter((l) => l.sessionId === session.id);
        if (here.some((l) => l.coachId === coach.id)) {
          alreadyAssigned += 1;
          continue;
        }
        if (SLOT_ROLES.includes(input.role) && here.some((l) => l.role === input.role)) takenSlots.push(session.id);
        todo.push(session);
      }
      if (takenSlots.length > 0) {
        throw new BusinessRuleError('ROLE_TAKEN', `${input.role.replace('_', ' ')} is already filled on ${takenSlots.length} of these sessions. Pick another role or remove that coach first.`, { sessionIds: takenSlots });
      }

      const leaveDays = new Set(await this.leave.onLeave(coach.id, [...new Set(todo.map((s) => s.sessionDate))]));
      if (leaveDays.size > 0) throw new BusinessRuleError('COACH_ON_LEAVE', `${coach.fullName} is on approved leave on ${[...leaveDays].sort().join(', ')}.`, { dates: [...leaveDays] }); // BR-24

      await locks.coaches([coach.id]); // CC-01: clash check and insert happen under the coach lock
      const clashes = await assignments.clashes(coach.id, todo.map(toSlot));
      if (clashes.length > 0) throw clashError(coach, clashes);

      await assignments.createMany(todo.map((s) => ({ sessionId: s.id, coachId: coach.id, role: input.role, assignedBy: actor.userId })));
      if (todo.length > 0) {
        const sessionIds = todo.map((s) => s.id);
        await events.append('COACH_ASSIGNED', { coachId: coach.id, role: input.role, sessionIds });
        await audit.append(auditFrom(actor, {
          action: 'coach_assignment.create', entityType: 'coach', entityId: coach.id,
          after: { role: input.role, sessions: sessionIds.length, firstSessionId: sessionIds[0], batchId: input.batchId ?? null },
        }));
      }
      return { created: todo.length, alreadyAssigned, skipped };
    });
  }

  /** Swap the coach or change the role on one session (ad hoc cover). Needs a reason. */
  async change(actor: ActorContext, id: string, patch: { coachId?: string | undefined; role?: AssignmentRole | undefined }, change: ConfirmedChange): Promise<void> {
    if (!CAN_ASSIGN.has(actor.role)) throw new ForbiddenError('Only the Admin or a Super Coach can assign coaches');
    await this.deps.uow.run(async ({ locks, assignments, classSessions, coaches, audit, events }) => {
      const current = await assignments.findLive(id);
      if (!current) throw new NotFoundError('Assignment', id);
      const session = await this.requireOpenSession(classSessions, current.sessionId);
      const coachId = patch.coachId ?? current.coachId;
      const role = patch.role ?? current.role;
      if (coachId === current.coachId && role === current.role) return;

      const coach = await this.requireAssignable(coaches, coachId);
      const here = (await assignments.liveForSessions([session.id])).filter((l) => l.id !== id);
      if (coachId !== current.coachId && here.some((l) => l.coachId === coachId)) throw new BusinessRuleError('ALREADY_ASSIGNED', `${coach.fullName} is already on this session.`);
      if (SLOT_ROLES.includes(role) && here.some((l) => l.role === role)) throw new BusinessRuleError('ROLE_TAKEN', `${role.replace('_', ' ')} is already filled on this session.`, { sessionIds: [session.id] });
      if (coachId !== current.coachId) {
        if ((await this.leave.onLeave(coachId, [session.sessionDate])).length > 0) throw new BusinessRuleError('COACH_ON_LEAVE', `${coach.fullName} is on approved leave that day.`, { dates: [session.sessionDate] });
        await locks.coaches([coachId]); // CC-01
        const clashes = await assignments.clashes(coachId, [toSlot(session)], id);
        if (clashes.length > 0) throw clashError(coach, clashes);
      }

      await assignments.update(id, { ...(coachId !== current.coachId ? { coachId } : {}), ...(role !== current.role ? { role } : {}) });
      await events.append('COACH_ASSIGNMENT_CHANGED', { assignmentId: id, sessionId: session.id, fromCoachId: current.coachId, toCoachId: coachId, role });
      await audit.append(auditFrom(actor, {
        action: 'coach_assignment.update', entityType: 'coach', entityId: coachId,
        before: { coachId: current.coachId, role: current.role }, after: { coachId, role, sessionId: session.id }, reason: change.reason,
      }));
    });
  }

  async remove(actor: ActorContext, id: string, change: ConfirmedChange): Promise<void> {
    if (!CAN_ASSIGN.has(actor.role)) throw new ForbiddenError('Only the Admin or a Super Coach can assign coaches');
    await this.deps.uow.run(async ({ assignments, classSessions, audit, events }) => {
      const current = await assignments.findLive(id);
      if (!current) throw new NotFoundError('Assignment', id);
      await this.requireOpenSession(classSessions, current.sessionId);
      await assignments.remove([id], { at: this.deps.clock.now(), by: actor.userId, reason: change.reason });
      await events.append('COACH_UNASSIGNED', { assignmentId: id, sessionId: current.sessionId, coachId: current.coachId });
      await audit.append(auditFrom(actor, { action: 'coach_assignment.remove', entityType: 'coach', entityId: current.coachId, before: { sessionId: current.sessionId, role: current.role }, reason: change.reason }));
    });
  }

  /** A moved session keeps its coaches, except any who are already busy at the new time (they are reported, not double booked). */
  async sessionRescheduled(repos: unknown, actor: ActorContext, move: { fromSessionId: string; toSessionId: string; startAt: Date; endAt: Date }): Promise<{ carried: number; dropped: string[] }> {
    const { assignments, locks } = repos as Pick<AssignmentRepos, 'assignments' | 'locks'>;
    const live = await assignments.liveForSessions([move.fromSessionId]);
    await locks.coaches(live.map((a) => a.coachId)); // CC-01
    const kept = [];
    const dropped: string[] = [];
    for (const a of live) {
      const [clash] = await assignments.clashes(a.coachId, [{ sessionId: move.toSessionId, startAt: move.startAt, endAt: move.endAt }]);
      if (clash) dropped.push(a.coachId);
      else kept.push(a);
    }
    await assignments.createMany(kept.map((a) => ({ sessionId: move.toSessionId, coachId: a.coachId, role: a.role, assignedBy: a.assignedBy })));
    await assignments.remove(live.map((a) => a.id), { at: this.deps.clock.now(), by: actor.userId, reason: 'Session rescheduled' });
    return { carried: kept.length, dropped };
  }

  private checkRange(from: string, to: string): void {
    if (to < from) throw new ValidationError('The end date is before the start date');
    if (daysBetween(from, to) > MAX_RANGE_DAYS) throw new ValidationError(`Choose a range of at most ${MAX_RANGE_DAYS} days`);
  }

  private async requireAssignable(coaches: CoachRepository, id: string): Promise<CoachRecord> {
    const coach = await coaches.findById(id);
    if (!coach) throw new NotFoundError('Coach', id);
    if (coach.status !== 'ACTIVE' || !isAssignable(coach)) throw new BusinessRuleError('COACH_NOT_ACTIVE', `${coach.fullName} is not an active coach, so cannot be assigned.`); // A-02
    return coach;
  }

  private async requireOpenSession(classSessions: AssignmentRepos['classSessions'], id: string): Promise<SessionWithCentre> {
    const session = await classSessions.findById(id);
    if (!session) throw new NotFoundError('Session', id);
    if (!isOpen(session, this.deps.clock.now())) throw new BusinessRuleError('SESSION_NOT_ASSIGNABLE', 'Assignments can only change on upcoming sessions that are still scheduled.'); // A-01
    return session;
  }
}

const isOpen = (s: { status: string; startAt: Date }, now: Date) => s.status === 'SCHEDULED' && s.startAt > now;
/** Who may write assignments: the Admin and the Super Coach. */
const CAN_ASSIGN: ReadonlySet<string> = new Set(['ADMIN', 'SUPER_COACH']);
const isAssignable = (c: { roles: readonly string[] }) => c.roles.includes('COACH') || c.roles.includes('SUPER_COACH');
const toSlot = (s: { id: string; startAt: Date; endAt: Date }): TimeSlot => ({ sessionId: s.id, startAt: s.startAt, endAt: s.endAt });

function clashError(coach: CoachRecord, clashes: Clash[]): BusinessRuleError {
  const first = clashes[0]!;
  const more = clashes.length > 1 ? ` (and ${clashes.length - 1} more)` : '';
  return new BusinessRuleError(
    'COACH_CLASH',
    `${coach.fullName} is already on "${first.with.batchName}" at ${istTime(first.with.startAt)}${more}. A coach cannot be in two places at once.`,
    { sessionIds: clashes.map((c) => c.sessionId) },
  );
}

