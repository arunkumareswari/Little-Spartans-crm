import type { Prisma } from '@prisma/client';
import type { DbClient } from '../../lib/prisma.js';
import { dateToIso, isoToDate } from '../../lib/time-ist.js';
import type { CoachLeaveChecker } from '../assignments/assignment.service.js';
import { LIVE_STATUSES, type LeaveFilter, type LeaveRecord, type LeaveStatus, type LeaveView, type NewLeave } from './leave.types.js';

/** Persistence of coach leave. Services depend on this interface, not on Prisma. */
export interface LeaveRepository extends CoachLeaveChecker {
  create(input: NewLeave): Promise<string>;
  find(id: string): Promise<LeaveRecord | null>;
  list(filter: LeaveFilter): Promise<LeaveView[]>;
  /** Leaves of the coach that hold days overlapping [from, to]. */
  overlapping(coachId: string, from: string, to: string, excludeId?: string): Promise<number>;
  /** Moves a leave from `from` to a new state; false when someone else already moved it. */
  transition(id: string, from: LeaveStatus[], patch: Prisma.CoachLeaveUncheckedUpdateManyInput): Promise<boolean>;
  /** Content edit of a returned leave (the status moves with `transition`). */
  rewrite(id: string, changes: Pick<NewLeave, 'dateFrom' | 'dateTo' | 'leaveType' | 'half' | 'reason'>): Promise<void>;
}

const select = {
  id: true, dateFrom: true, dateTo: true, leaveType: true, half: true, reason: true, status: true, scComment: true, scAt: true, scActorId: true, adminComment: true, adminAt: true, adminActorId: true, createdAt: true,
  coach: { select: { id: true, code: true, user: { select: { fullName: true } } } },
} as const satisfies Prisma.CoachLeaveSelect;

type Row = Prisma.CoachLeaveGetPayload<{ select: typeof select }>;
const toView = (r: Row, names: Map<string, string>): LeaveView => ({
  id: r.id, dateFrom: dateToIso(r.dateFrom), dateTo: dateToIso(r.dateTo), leaveType: r.leaveType, half: r.half, reason: r.reason, status: r.status,
  scComment: r.scComment, scAt: r.scAt, scByName: r.scActorId ? (names.get(r.scActorId) ?? null) : null,
  adminComment: r.adminComment, adminAt: r.adminAt, adminByName: r.adminActorId ? (names.get(r.adminActorId) ?? null) : null, createdAt: r.createdAt,
  coach: { id: r.coach.id, code: r.coach.code, name: r.coach.user.fullName },
});

export class PrismaLeaveRepository implements LeaveRepository {
  constructor(private readonly db: DbClient) {}

  async create(input: NewLeave): Promise<string> {
    const row = await this.db.coachLeave.create({
      data: { coachId: input.coachId, dateFrom: isoToDate(input.dateFrom), dateTo: isoToDate(input.dateTo), leaveType: input.leaveType, half: input.half, reason: input.reason },
      select: { id: true },
    });
    return row.id;
  }

  async find(id: string): Promise<LeaveRecord | null> {
    const r = await this.db.coachLeave.findUnique({ where: { id } });
    return r ? { id: r.id, coachId: r.coachId, dateFrom: dateToIso(r.dateFrom), dateTo: dateToIso(r.dateTo), leaveType: r.leaveType, half: r.half, reason: r.reason, status: r.status } : null;
  }

  async list(f: LeaveFilter): Promise<LeaveView[]> {
    const rows = await this.db.coachLeave.findMany({
      where: {
        ...(f.status ? { status: f.status } : {}),
        ...(f.coachId ? { coachId: f.coachId } : {}),
        ...(f.from ? { dateTo: { gte: isoToDate(f.from) } } : {}),
        ...(f.to ? { dateFrom: { lte: isoToDate(f.to) } } : {}),
      },
      select,
      orderBy: [{ createdAt: 'desc' }],
      take: 500,
    });
    // The reviewers' names, in one query.
    const ids = [...new Set(rows.flatMap((r) => [r.scActorId, r.adminActorId]).filter((x): x is string => Boolean(x)))];
    const users = ids.length ? await this.db.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } }) : [];
    const names = new Map(users.map((u) => [u.id, u.fullName]));
    return rows.map((r) => toView(r, names));
  }

  overlapping(coachId: string, from: string, to: string, excludeId?: string): Promise<number> {
    return this.db.coachLeave.count({
      where: { coachId, status: { in: [...LIVE_STATUSES] }, dateFrom: { lte: isoToDate(to) }, dateTo: { gte: isoToDate(from) }, ...(excludeId ? { id: { not: excludeId } } : {}) },
    });
  }

  async transition(id: string, from: LeaveStatus[], patch: Prisma.CoachLeaveUncheckedUpdateManyInput): Promise<boolean> {
    const res = await this.db.coachLeave.updateMany({ where: { id, status: { in: from } }, data: patch });
    return res.count === 1;
  }

  async rewrite(id: string, c: Pick<NewLeave, 'dateFrom' | 'dateTo' | 'leaveType' | 'half' | 'reason'>): Promise<void> {
    await this.db.coachLeave.update({ where: { id }, data: { dateFrom: isoToDate(c.dateFrom), dateTo: isoToDate(c.dateTo), leaveType: c.leaveType, half: c.half, reason: c.reason } });
  }

  /** BR-24: the dates on which the coach has approved leave. A half day also takes the coach off the day (the session time is not compared). */
  async onLeave(coachId: string, dates: string[]): Promise<string[]> {
    if (dates.length === 0) return [];
    const sorted = [...dates].sort();
    const leaves = await this.db.coachLeave.findMany({
      where: { coachId, status: 'APPROVED', dateFrom: { lte: isoToDate(sorted[sorted.length - 1]!) }, dateTo: { gte: isoToDate(sorted[0]!) } },
      select: { dateFrom: true, dateTo: true },
    });
    return dates.filter((d) => leaves.some((l) => dateToIso(l.dateFrom) <= d && d <= dateToIso(l.dateTo)));
  }
}
