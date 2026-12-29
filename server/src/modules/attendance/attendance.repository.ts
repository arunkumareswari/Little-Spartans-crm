import type { DbClient } from '../../lib/prisma.js';
import { dateToIso, isoToDate } from '../../lib/time-ist.js';
import { ageInMonths } from '../kids/age.js';
import { LIVE_MOVE } from '../compensation/class-move.repository.js';
import type { SessionDependencies } from '../scheduling/session-dependencies.js';
import type { Approval, AttendanceFilter, AttendanceRecord, AttendanceView, NewMark, RosterKid, RosterProfile, SummaryData } from './attendance.types.js';

/** Persistence of attendance marks. Services depend on this interface, not on Prisma. */
export interface AttendanceRepository extends SessionDependencies {
  /** Kids with an active enrolment in the batch that covers `date`. */
  rosterOf(batchId: string, date: string): Promise<RosterKid[]>;
  forSession(sessionId: string): Promise<AttendanceRecord[]>;
  /** Creates the mark or changes it (version + 1); returns the stored row. */
  upsert(mark: NewMark): Promise<AttendanceRecord>;
  list(filter: AttendanceFilter, today: string): Promise<AttendanceView[]>;
  /** Sessions of the range with enrolments, marks and make-up bookings, for the overview. */
  summaryData(range: { from: string; to: string; centerId?: string | undefined }): Promise<SummaryData>;
  /** Kids by id, even when no longer on a roster (old marks shown in a roster). */
  kidsByIds(ids: string[]): Promise<Array<{ id: string; code: string; name: string }>>;
  /** Date of birth, gender, special-needs flag and the primary parent of each kid. */
  profilesOf(childIds: string[]): Promise<Map<string, RosterProfile>>;
}

const fullName = (c: { firstName: string; lastName: string | null }) => [c.firstName, c.lastName].filter(Boolean).join(' ');

type Row = { id: string; sessionId: string; childId: string; enrolmentId: string; status: 'PRESENT' | 'ABSENT'; markedBy: string; markedAt: Date; overrideReason: string | null; approvalStatus: Approval; version: number };
const toRecord = (r: Row): AttendanceRecord => ({
  id: r.id, sessionId: r.sessionId, childId: r.childId, enrolmentId: r.enrolmentId, status: r.status, markedBy: r.markedBy, markedAt: r.markedAt, overrideReason: r.overrideReason, approvalStatus: r.approvalStatus, version: r.version,
});

export class PrismaAttendanceRepository implements AttendanceRepository {
  constructor(private readonly db: DbClient) {}

  async hasDependents(sessionIds: string[]): Promise<Set<string>> {
    if (sessionIds.length === 0) return new Set();
    const rows = await this.db.attendance.findMany({ where: { sessionId: { in: sessionIds } }, select: { sessionId: true }, distinct: ['sessionId'] });
    return new Set(rows.map((r) => r.sessionId));
  }

  async rosterOf(batchId: string, date: string): Promise<RosterKid[]> {
    const d = isoToDate(date);
    const rows = await this.db.enrolment.findMany({
      where: { batchId, status: 'ACTIVE', startDate: { lte: d }, endDate: { gte: d } },
      include: { child: { select: { id: true, code: true, firstName: true, lastName: true } } },
      orderBy: [{ child: { firstName: 'asc' } }, { child: { code: 'asc' } }],
    });
    return rows.map((e) => ({ enrolmentId: e.id, childId: e.child.id, code: e.child.code, name: fullName(e.child), kind: 'REGULAR' as const, endDate: dateToIso(e.endDate), bookingId: null }));
  }

  async forSession(sessionId: string): Promise<AttendanceRecord[]> {
    return (await this.db.attendance.findMany({ where: { sessionId } })).map(toRecord);
  }

  async upsert(m: NewMark): Promise<AttendanceRecord> {
    const row = await this.db.attendance.upsert({
      where: { sessionId_childId: { sessionId: m.sessionId, childId: m.childId } },
      create: { sessionId: m.sessionId, childId: m.childId, enrolmentId: m.enrolmentId, status: m.status, markedBy: m.by, markedAt: m.at, overrideReason: m.overrideReason ?? null, approvalStatus: m.approvalStatus },
      update: { status: m.status, markedBy: m.by, markedAt: m.at, overrideReason: m.overrideReason ?? null, approvalStatus: m.approvalStatus, reviewedBy: null, reviewedAt: null, reviewNote: null, version: { increment: 1 } },
    });
    return toRecord(row);
  }

  async list(f: AttendanceFilter, today: string): Promise<AttendanceView[]> {
    const rows = await this.db.attendance.findMany({
      where: {
        ...(f.sessionId ? { sessionId: f.sessionId } : {}),
        ...(f.childId ? { childId: f.childId } : {}),
        ...(f.status ? { status: f.status } : {}),
        session: {
          ...(f.from || f.to ? { sessionDate: { ...(f.from ? { gte: isoToDate(f.from) } : {}), ...(f.to ? { lte: isoToDate(f.to) } : {}) } } : {}),
          ...(f.centerId ? { batch: { centerId: f.centerId } } : {}),
          ...(f.coachId ? { assignments: { some: { coachId: f.coachId, status: 'ACTIVE' as const } } } : {}),
        },
      },
      select: {
        id: true, status: true, markedBy: true, markedAt: true, overrideReason: true, approvalStatus: true, reviewNote: true,
        child: { select: { id: true, code: true, firstName: true, lastName: true, dob: true, gender: true } },
        session: { select: { id: true, sessionDate: true, startAt: true, assignments: { where: { status: 'ACTIVE' }, select: { coach: { select: { user: { select: { fullName: true } } } } } }, batch: { select: { id: true, name: true, center: { select: { id: true, name: true } }, program: { select: { id: true, name: true } } } } } },
      },
      orderBy: [{ session: { sessionDate: 'desc' } }, { child: { firstName: 'asc' } }],
      take: 1000,
    });
    const markers = await this.db.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.markedBy))] } }, select: { id: true, fullName: true } });
    const markerName = new Map(markers.map((u) => [u.id, u.fullName]));
    return rows.map((r) => ({
      id: r.id, status: r.status, markedAt: r.markedAt, overridden: r.overrideReason !== null,
      approvalStatus: r.approvalStatus, reviewNote: r.reviewNote,
      coachName: r.session.assignments.map((a) => a.coach.user.fullName).join(', ') || null,
      markedByName: markerName.get(r.markedBy) ?? null,
      child: { id: r.child.id, code: r.child.code, name: fullName(r.child), ageMonths: ageInMonths(dateToIso(r.child.dob), today), gender: r.child.gender },
      session: { id: r.session.id, sessionDate: dateToIso(r.session.sessionDate), startAt: r.session.startAt, batch: { id: r.session.batch.id, name: r.session.batch.name }, center: r.session.batch.center, program: r.session.batch.program },
    }));
  }

  async summaryData({ from, to, centerId }: { from: string; to: string; centerId?: string | undefined }): Promise<SummaryData> {
    const sessions = await this.db.session.findMany({
      where: { status: { in: ['SCHEDULED', 'COMPLETED'] }, sessionDate: { gte: isoToDate(from), lte: isoToDate(to) }, ...(centerId ? { batch: { centerId } } : {}) },
      select: { id: true, sessionDate: true, batch: { select: { id: true, name: true, center: { select: { id: true, name: true } } } } },
    });
    const ids = sessions.map((x) => x.id);
    const batchIds = [...new Set(sessions.map((x) => x.batch.id))];
    const [enrolments, marks, bookings, moves] = await Promise.all([
      this.db.enrolment.findMany({ where: { batchId: { in: batchIds }, status: 'ACTIVE' }, select: { batchId: true, startDate: true, endDate: true } }),
      this.db.attendance.groupBy({ by: ['sessionId', 'status'], where: { sessionId: { in: ids } }, _count: true }),
      this.db.compensationBooking.groupBy({ by: ['targetSessionId'], where: { targetSessionId: { in: ids }, status: { not: 'CANCELLED' } }, _count: true }),
      this.db.classMove.findMany({ where: { ...LIVE_MOVE, OR: [{ fromSessionId: { in: ids } }, { toSessionId: { in: ids } }] }, select: { fromSessionId: true, toSessionId: true } }),
    ]);
    // Make-up kids and kids moved in add to a class; kids moved out leave it.
    const extra = new Map(bookings.map((b) => [b.targetSessionId, b._count]));
    for (const m of moves) {
      extra.set(m.toSessionId, (extra.get(m.toSessionId) ?? 0) + 1);
      extra.set(m.fromSessionId, (extra.get(m.fromSessionId) ?? 0) - 1);
    }
    return {
      sessions: sessions.map((x) => ({ id: x.id, date: dateToIso(x.sessionDate), batchId: x.batch.id, batchName: x.batch.name, centerId: x.batch.center.id, centerName: x.batch.center.name })),
      enrolments: enrolments.map((e) => ({ batchId: e.batchId, startDate: dateToIso(e.startDate), endDate: dateToIso(e.endDate) })),
      marks: marks.map((m) => ({ sessionId: m.sessionId, status: m.status, count: m._count })),
      bookings: [...extra].map(([sessionId, count]) => ({ sessionId, count })),
    };
  }

  async profilesOf(childIds: string[]): Promise<Map<string, RosterProfile>> {
    if (childIds.length === 0) return new Map();
    const rows = await this.db.child.findMany({
      where: { id: { in: childIds } },
      select: { id: true, dob: true, gender: true, specialNeeds: true, guardianships: { orderBy: { isPrimary: 'desc' }, take: 1, select: { parent: { select: { fullName: true, phoneE164: true } } } } },
    });
    return new Map(rows.map((c) => [c.id, { dob: dateToIso(c.dob), gender: c.gender, specialNeeds: c.specialNeeds, parentName: c.guardianships[0]?.parent.fullName ?? null, parentPhone: c.guardianships[0]?.parent.phoneE164 ?? null }]));
  }

  async kidsByIds(ids: string[]): Promise<Array<{ id: string; code: string; name: string }>> {
    if (ids.length === 0) return [];
    const rows = await this.db.child.findMany({ where: { id: { in: ids } }, select: { id: true, code: true, firstName: true, lastName: true } });
    return rows.map((c) => ({ id: c.id, code: c.code, name: fullName(c) }));
  }
}
