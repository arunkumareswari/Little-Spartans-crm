import type { Prisma } from '@prisma/client';
import { dateToIso, isoToDate } from '../../lib/time-ist.js';
import type { DbClient } from '../../lib/prisma.js';
import type { SessionDependencies } from '../scheduling/session-dependencies.js';
import type { AssignmentFilter, AssignmentRecord, AssignmentRole, AssignmentView, Clash, NewAssignment, TimeSlot } from './assignment.types.js';

/** Persistence of coach assignments (module 1, CLS-04). Services depend on this interface, not on Prisma. */
export interface AssignmentRepository {
  createMany(rows: NewAssignment[]): Promise<void>;
  /** A live (ACTIVE) assignment by id. */
  findLive(id: string): Promise<AssignmentRecord | null>;
  liveForSessions(sessionIds: string[]): Promise<AssignmentRecord[]>;
  list(filter: AssignmentFilter): Promise<AssignmentView[]>;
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

  async createMany(rows: NewAssignment[]): Promise<void> {
    if (rows.length > 0) await this.db.coachAssignment.createMany({ data: rows });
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
