import type { DbClient } from '../../lib/prisma.js';
import { dateToIso, isoToDate } from '../../lib/time-ist.js';
import type { SessionDependencies } from '../scheduling/session-dependencies.js';

/** A move counts while it is not cancelled and both classes still take place; otherwise the kid is in their own class. */
export const LIVE_MOVE = {
  cancelledAt: null,
  fromSession: { status: { in: ['SCHEDULED', 'COMPLETED'] as Array<'SCHEDULED' | 'COMPLETED'> } },
  toSession: { status: { in: ['SCHEDULED', 'COMPLETED'] as Array<'SCHEDULED' | 'COMPLETED'> } },
};

const fullName = (c: { firstName: string; lastName: string | null }) => [c.firstName, c.lastName].filter(Boolean).join(' ');

const sessionSelect = {
  id: true, sessionDate: true, startAt: true, endAt: true, status: true,
  assignments: { where: { status: 'ACTIVE' as const }, select: { coach: { select: { user: { select: { fullName: true } } } } } },
  batch: { select: { id: true, name: true, center: { select: { id: true, name: true } }, program: { select: { id: true, name: true } } } },
} as const;

type SessionRow = { id: string; sessionDate: Date; startAt: Date; endAt: Date; status: string; assignments: Array<{ coach: { user: { fullName: string } } }>; batch: { id: string; name: string; center: { id: string; name: string }; program: { id: string; name: string } } };

export interface MoveClass {
  sessionId: string;
  sessionDate: string;
  startAt: Date;
  endAt: Date;
  status: string;
  batch: { id: string; name: string };
  center: { id: string; name: string };
  program: { id: string; name: string };
  coaches: string[];
}

const toClass = (s: SessionRow): MoveClass => ({
  sessionId: s.id, sessionDate: dateToIso(s.sessionDate), startAt: s.startAt, endAt: s.endAt, status: s.status,
  batch: { id: s.batch.id, name: s.batch.name }, center: s.batch.center, program: s.batch.program,
  coaches: s.assignments.map((a) => a.coach.user.fullName),
});

export interface MoveView {
  id: string;
  child: { id: string; code: string; name: string };
  from: MoveClass;
  to: MoveClass;
}

/** An enrolment whose classes can be moved. */
export interface MovableEnrolment {
  enrolmentId: string;
  child: { id: string; code: string; name: string };
  batch: { id: string; name: string };
  center: { id: string; name: string };
  program: { id: string; name: string };
  startDate: string;
  endDate: string;
}

const enrolmentInclude = {
  child: { select: { id: true, code: true, firstName: true, lastName: true } },
  batch: { select: { id: true, name: true, center: { select: { id: true, name: true } }, program: { select: { id: true, name: true } } } },
} as const;

type EnrolmentRow = { id: string; startDate: Date; endDate: Date; child: { id: string; code: string; firstName: string; lastName: string | null }; batch: { id: string; name: string; center: { id: string; name: string }; program: { id: string; name: string } } };

const toEnrolment = (e: EnrolmentRow): MovableEnrolment => ({
  enrolmentId: e.id, child: { id: e.child.id, code: e.child.code, name: fullName(e.child) },
  batch: { id: e.batch.id, name: e.batch.name }, center: e.batch.center, program: e.batch.program,
  startDate: dateToIso(e.startDate), endDate: dateToIso(e.endDate),
});

export class PrismaClassMoveRepository implements SessionDependencies {
  constructor(private readonly db: DbClient) {}

  async hasDependents(sessionIds: string[]): Promise<Set<string>> {
    if (sessionIds.length === 0) return new Set();
    const rows = await this.db.classMove.findMany({ where: { OR: [{ fromSessionId: { in: sessionIds } }, { toSessionId: { in: sessionIds } }] }, select: { fromSessionId: true, toSessionId: true } });
    const wanted = new Set(sessionIds);
    return new Set(rows.flatMap((r) => [r.fromSessionId, r.toSessionId]).filter((id) => wanted.has(id)));
  }

  /** Kids who left this class for another location, and kids who come to it from another one. */
  async forSession(sessionId: string): Promise<{ out: string[]; in: Array<{ enrolmentId: string; childId: string; code: string; name: string }> }> {
    const rows = await this.db.classMove.findMany({
      where: { ...LIVE_MOVE, OR: [{ fromSessionId: sessionId }, { toSessionId: sessionId }], enrolment: { status: 'ACTIVE' } },
      include: { child: { select: { id: true, code: true, firstName: true, lastName: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return {
      out: rows.filter((r) => r.fromSessionId === sessionId).map((r) => r.childId),
      in: rows.filter((r) => r.toSessionId === sessionId).map((r) => ({ enrolmentId: r.enrolmentId, childId: r.child.id, code: r.child.code, name: fullName(r.child) })),
    };
  }

  /** Active enrolments of kids whose name or ID has every word of the search. */
  async findKids(search: string, today: string): Promise<MovableEnrolment[]> {
    const words = search.trim().split(/\s+/).filter(Boolean);
    const rows = await this.db.enrolment.findMany({
      where: {
        status: 'ACTIVE', endDate: { gte: isoToDate(today) },
        child: { AND: words.map((w) => ({ OR: [{ firstName: { contains: w, mode: 'insensitive' as const } }, { lastName: { contains: w, mode: 'insensitive' as const } }, { code: { contains: w, mode: 'insensitive' as const } }] })) },
      },
      include: enrolmentInclude,
      orderBy: [{ child: { firstName: 'asc' } }, { child: { code: 'asc' } }],
      take: 10,
    });
    return rows.map(toEnrolment);
  }

  async enrolment(id: string): Promise<(MovableEnrolment & { status: string; dob: string }) | null> {
    const e = await this.db.enrolment.findUnique({ where: { id }, include: { ...enrolmentInclude, child: { select: { id: true, code: true, firstName: true, lastName: true, dob: true } } } });
    return e ? { ...toEnrolment(e), status: e.status, dob: dateToIso(e.child.dob) } : null;
  }

  /** Classes of the enrolment's own batch that have not started. */
  async ownClasses(batchId: string, from: string, to: string, after: Date): Promise<MoveClass[]> {
    const rows = await this.db.session.findMany({
      where: { batchId, status: 'SCHEDULED', startAt: { gt: after }, sessionDate: { gte: isoToDate(from), lte: isoToDate(to) } },
      select: sessionSelect, orderBy: { startAt: 'asc' }, take: 120,
    });
    return rows.map(toClass);
  }

  /** Ids of the given own classes the kid already has a mark for. */
  async markedOf(childId: string, sessionIds: string[]): Promise<Set<string>> {
    const rows = await this.db.attendance.findMany({ where: { childId, sessionId: { in: sessionIds } }, select: { sessionId: true } });
    return new Set(rows.map((r) => r.sessionId));
  }

  async liveFor(childId: string): Promise<Array<{ fromSessionId: string; toSessionId: string }>> {
    return this.db.classMove.findMany({ where: { ...LIVE_MOVE, childId }, select: { fromSessionId: true, toSessionId: true } });
  }

  async list(from: Date): Promise<MoveView[]> {
    const rows = await this.db.classMove.findMany({
      where: { ...LIVE_MOVE, toSession: { ...LIVE_MOVE.toSession, endAt: { gte: from } } },
      include: { child: { select: { id: true, code: true, firstName: true, lastName: true } }, fromSession: { select: sessionSelect }, toSession: { select: sessionSelect } },
      orderBy: { toSession: { startAt: 'asc' } }, take: 500,
    });
    return rows.map((r) => ({ id: r.id, child: { id: r.child.id, code: r.child.code, name: fullName(r.child) }, from: toClass(r.fromSession), to: toClass(r.toSession) }));
  }

  async find(id: string) {
    return this.db.classMove.findUnique({ where: { id }, include: { fromSession: { select: { startAt: true } }, toSession: { select: { startAt: true } } } });
  }

  async create(i: { childId: string; enrolmentId: string; fromSessionId: string; toSessionId: string; by: string }): Promise<string> {
    // A move that stopped counting (one of its classes was cancelled) must not block a new one for the same class.
    await this.db.classMove.updateMany({ where: { childId: i.childId, fromSessionId: i.fromSessionId, cancelledAt: null }, data: { cancelledAt: new Date(), cancelledBy: i.by } });
    return (await this.db.classMove.create({ data: { childId: i.childId, enrolmentId: i.enrolmentId, fromSessionId: i.fromSessionId, toSessionId: i.toSessionId, createdBy: i.by }, select: { id: true } })).id;
  }

  async cancel(id: string, by: string, at: Date): Promise<boolean> {
    return (await this.db.classMove.updateMany({ where: { id, cancelledAt: null }, data: { cancelledAt: at, cancelledBy: by } })).count === 1;
  }
}
