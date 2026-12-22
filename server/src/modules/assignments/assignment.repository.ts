import type { Prisma } from '@prisma/client';
import { dateToIso, isoToDate } from '../../lib/time-ist.js';
import type { DbClient } from '../../lib/prisma.js';
import type { SessionDependencies } from '../scheduling/session-dependencies.js';
import { LEAVE_REMOVAL, type AssignmentFilter, type AssignmentRecord, type AssignmentRole, type AssignmentView, type Clash, type LeaveGap, type NewAssignment, type Replacement, type TimeSlot } from './assignment.types.js';

/** Persistence of coach assignments (module 1, CLS-04). Services depend on this interface, not on Prisma. */
export interface AssignmentRepository {
  createMany(rows: NewAssignment[]): Promise<void>;
  /** True while the user may still assign coaches (the database allows only the Admin or a Super Coach). */
  mayAssign(userId: string): Promise<boolean>;
  /** A live (ACTIVE) assignment by id. */
  findLive(id: string): Promise<AssignmentRecord | null>;
  liveForSessions(sessionIds: string[]): Promise<AssignmentRecord[]>;
  list(filter: AssignmentFilter): Promise<AssignmentView[]>;
  /** LV-07: scheduled classes in [from, to] whose COACH_1 was taken off for leave and that have no COACH_1 yet. */
  leaveGaps(from: string, to: string): Promise<LeaveGap[]>;
  /** Coach swaps among the latest 500 assignment changes, newest first; `coachId` keeps those the coach was part of. */
  replacements(coachId?: string): Promise<Replacement[]>;
  /** Slots where the coach already has a live assignment on a SCHEDULED session that overlaps. `ignoreAssignmentId` skips one row (a swap). */
  clashes(coachId: string, slots: TimeSlot[], ignoreAssignmentId?: string): Promise<Clash[]>;
  update(id: string, patch: { coachId?: string; role?: AssignmentRole }): Promise<void>;
  remove(ids: string[], details: { at: Date; by: string; reason: string }): Promise<void>;
  /** Live assignments of the coach on SCHEDULED sessions that start after `now` (C-07). */
  countUpcomingForCoach(coachId: string, now: Date): Promise<number>;
}

const recordSelect = { id: true, sessionId: true, coachId: true, role: true, assignedBy: true, assignedAt: true } as const satisfies Prisma.CoachAssignmentSelect;

const viewSelect = {
  id: true, role: true, assignedAt: true,
  coach: { select: { id: true, code: true, user: { select: { fullName: true } } } },
  session: {
    select: {
      id: true, sessionDate: true, startAt: true, endAt: true, status: true,
      batch: { select: { id: true, name: true, center: { select: { id: true, name: true } }, program: { select: { id: true, name: true } } } },
    },
  },
} as const satisfies Prisma.CoachAssignmentSelect;

export class PrismaAssignmentRepository implements AssignmentRepository, SessionDependencies {
  constructor(private readonly db: DbClient) {}

  async replacements(coachId?: string): Promise<Replacement[]> {
    const logs = await this.db.auditLog.findMany({ where: { action: 'coach_assignment.update' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 500 });
    const swaps = logs.flatMap((log) => {
      const before = log.before as { coachId?: string } | null;
      const after = log.after as { coachId?: string; sessionId?: string } | null;
      if (!before?.coachId || !after?.coachId || !after.sessionId || before.coachId === after.coachId) return [];
      if (coachId && coachId !== before.coachId && coachId !== after.coachId) return [];
      return [{ log, from: before.coachId, to: after.coachId, sessionId: after.sessionId }];
    });
    if (swaps.length === 0) return [];
    const sessionIds = [...new Set(swaps.map((s) => s.sessionId))];
    const [sessions, coaches, users, live, attendance] = await Promise.all([
      this.db.session.findMany({ where: { id: { in: sessionIds } }, select: { id: true, sessionDate: true, startAt: true, endAt: true, status: true, batch: { select: { name: true, center: { select: { name: true } } } } } }),
      this.db.coach.findMany({ where: { id: { in: [...new Set(swaps.flatMap((s) => [s.from, s.to]))] } }, select: { id: true, user: { select: { fullName: true } } } }),
      this.db.user.findMany({ where: { id: { in: swaps.flatMap((s) => (s.log.actorUserId ? [s.log.actorUserId] : [])) } }, select: { id: true, fullName: true } }),
      this.db.coachAssignment.findMany({ where: { sessionId: { in: sessionIds }, status: 'ACTIVE' }, select: { id: true, sessionId: true, coachId: true } }),
      this.db.coachAttendance.findMany({ where: { sessionId: { in: sessionIds } }, select: { sessionId: true, coachId: true } }),
    ]);
    const session = new Map(sessions.map((s) => [s.id, s]));
    const coachName = new Map(coaches.map((c) => [c.id, c.user.fullName]));
    const userName = new Map(users.map((u) => [u.id, u.fullName]));
    return swaps.flatMap(({ log, from, to, sessionId }) => {
      const s = session.get(sessionId);
      if (!s) return [];
      return [{
        id: log.id, sessionId, sessionDate: dateToIso(s.sessionDate), startAt: s.startAt, endAt: s.endAt, sessionStatus: s.status,
        batchName: s.batch.name, centerName: s.batch.center.name,
        originalCoach: { id: from, name: coachName.get(from) ?? 'Coach' },
        replacementCoach: { id: to, name: coachName.get(to) ?? 'Coach' },
        reason: log.reason ?? '', assignedByName: (log.actorUserId && userName.get(log.actorUserId)) || 'Super Coach', assignedAt: log.createdAt,
        assignmentId: live.find((a) => a.sessionId === sessionId && a.coachId === to)?.id ?? null,
        attended: attendance.some((a) => a.sessionId === sessionId && a.coachId === to),
      }];
    });
  }

  async createMany(rows: NewAssignment[]): Promise<void> {
    if (rows.length > 0) await this.db.coachAssignment.createMany({ data: rows });
  }

  async mayAssign(userId: string): Promise<boolean> {
    return (await this.db.userRole.count({ where: { userId, role: { in: ['ADMIN', 'SUPER_COACH'] } } })) > 0;
  }

  async findLive(id: string): Promise<AssignmentRecord | null> {
    return this.db.coachAssignment.findFirst({ where: { id, status: 'ACTIVE' }, select: recordSelect });
  }

  async liveForSessions(sessionIds: string[]): Promise<AssignmentRecord[]> {
    if (sessionIds.length === 0) return [];
    return this.db.coachAssignment.findMany({ where: { sessionId: { in: sessionIds }, status: 'ACTIVE' }, select: recordSelect });
  }

  async list({ from, to, centerId, batchId, coachId }: AssignmentFilter): Promise<AssignmentView[]> {
    const rows = await this.db.coachAssignment.findMany({
      where: {
        status: 'ACTIVE',
        ...(coachId ? { coachId } : {}),
        session: {
          sessionDate: { gte: isoToDate(from), lte: isoToDate(to) },
          batch: { ...(batchId ? { id: batchId } : {}), ...(centerId ? { centerId } : {}) },
        },
      },
      select: viewSelect,
      orderBy: [{ session: { startAt: 'asc' } }, { role: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id, role: r.role, assignedAt: r.assignedAt,
      coach: { id: r.coach.id, code: r.coach.code, name: r.coach.user.fullName },
      session: {
        id: r.session.id, sessionDate: dateToIso(r.session.sessionDate), startAt: r.session.startAt, endAt: r.session.endAt, status: r.session.status,
        batch: { id: r.session.batch.id, name: r.session.batch.name }, center: r.session.batch.center, program: r.session.batch.program,
      },
    }));
  }

  async leaveGaps(from: string, to: string): Promise<LeaveGap[]> {
    const rows = await this.db.coachAssignment.findMany({
      where: {
        status: 'REMOVED', removeReason: LEAVE_REMOVAL, role: 'COACH_1',
        session: { status: 'SCHEDULED', sessionDate: { gte: isoToDate(from), lte: isoToDate(to) }, assignments: { none: { status: 'ACTIVE', role: 'COACH_1' } } },
      },
      select: { sessionId: true, session: { select: { sessionDate: true } }, coach: { select: { id: true, user: { select: { fullName: true } } } } },
      orderBy: { removedAt: 'desc' },
    });
    const seen = new Set<string>();
    return rows.filter((r) => !seen.has(r.sessionId) && seen.add(r.sessionId)).map((r) => ({
      sessionId: r.sessionId, sessionDate: dateToIso(r.session.sessionDate), coach: { id: r.coach.id, name: r.coach.user.fullName },
    }));
  }

  async clashes(coachId: string, slots: TimeSlot[], ignoreAssignmentId?: string): Promise<Clash[]> {
    if (slots.length === 0) return [];
    const earliest = new Date(Math.min(...slots.map((s) => s.startAt.getTime())));
    const latest = new Date(Math.max(...slots.map((s) => s.endAt.getTime())));
    const mine = await this.db.coachAssignment.findMany({
      where: {
        coachId, status: 'ACTIVE', ...(ignoreAssignmentId ? { id: { not: ignoreAssignmentId } } : {}),
        session: { status: 'SCHEDULED', startAt: { lt: latest }, endAt: { gt: earliest } },
      },
      select: { session: { select: { id: true, startAt: true, endAt: true, batch: { select: { name: true } } } } },
    });
    const clashes: Clash[] = [];
    for (const slot of slots) {
      const other = mine.find((m) => m.session.id !== slot.sessionId && m.session.startAt < slot.endAt && m.session.endAt > slot.startAt);
      if (other) clashes.push({ sessionId: slot.sessionId, with: { sessionId: other.session.id, batchName: other.session.batch.name, startAt: other.session.startAt } });
    }
    return clashes;
  }

  async update(id: string, patch: { coachId?: string; role?: AssignmentRole }): Promise<void> {
    await this.db.coachAssignment.update({ where: { id }, data: patch });
  }

  async remove(ids: string[], details: { at: Date; by: string; reason: string }): Promise<void> {
    if (ids.length === 0) return;
    await this.db.coachAssignment.updateMany({
      where: { id: { in: ids }, status: 'ACTIVE' },
      data: { status: 'REMOVED', removedAt: details.at, removedBy: details.by, removeReason: details.reason },
    });
  }

  async countUpcomingForCoach(coachId: string, now: Date): Promise<number> {
    return this.db.coachAssignment.count({ where: { coachId, status: 'ACTIVE', session: { status: 'SCHEDULED', startAt: { gt: now } } } });
  }

  /** A session with a live assignment is cancelled, never deleted, when its batch schedule changes (S-32). */
  async hasDependents(sessionIds: string[]): Promise<Set<string>> {
    const rows = await this.liveForSessions(sessionIds);
    return new Set(rows.map((r) => r.sessionId));
  }
}
