import { LIVE_MOVE } from './class-move.repository.js';
import type { CompBookingStatus, CompCreditStatus, SessionStatus } from '@prisma/client';
import type { DbClient } from '../../lib/prisma.js';
import { addDays, dateToIso, isoToDate } from '../../lib/time-ist.js';
import { planClasses } from '../plans/plan-classes.js';

export type { CompBookingStatus, CompCreditStatus };

const fullName = (c: { firstName: string; lastName: string | null }) => [c.firstName, c.lastName].filter(Boolean).join(' ');

type CoachNames = Array<{ coach: { user: { fullName: string } } }>;
const activeCoaches = { where: { status: 'ACTIVE' as const }, orderBy: { role: 'asc' as const }, select: { coach: { select: { user: { select: { fullName: true } } } } } };
const coachNames = (rows: CoachNames): string[] => rows.map((r) => r.coach.user.fullName);

export interface KidRef {
  id: string;
  code: string;
  name: string;
}

export interface CreditView {
  id: string;
  status: CompCreditStatus;
  expiresOn: string;
  createdAt: Date;
  child: KidRef;
  /** The missed session. */
  missed: { sessionId: string; sessionDate: string; batchName: string };
}

export interface BookingView {
  id: string;
  status: CompBookingStatus;
  cancelReason: string | null;
  createdAt: Date;
  child: KidRef;
  /** The missed class this one makes up for. */
  missed: { sessionDate: string; batchName: string };
  session: { id: string; status: SessionStatus; sessionDate: string; startAt: Date; endAt: Date; batch: { id: string; name: string }; center: { id: string; name: string }; program: { id: string; name: string }; coaches: string[] };
}

/** A renewed pack that has not started; its first class can make room for a compensation class. */
export interface RenewedPack {
  id: string;
  batchId: string;
  status: string;
  startDate: string;
  firstSessionDate: string;
}

export interface BookingRecord {
  sessionDate: string;
  batchId: string;
  movedEnrolmentId: string | null;
  id: string;
  creditId: string;
  childId: string;
  sessionId: string;
  status: CompBookingStatus;
  sessionStartAt: Date;
  sessionStatus: SessionStatus;
}

/** A session a kid could be booked into, with the seats already taken. */
export interface Candidate {
  sessionId: string;
  sessionDate: string;
  startAt: Date;
  endAt: Date;
  batch: { id: string; name: string; capacity: number };
  center: { id: string; name: string };
  program: { id: string; name: string; minAgeMonths: number; maxAgeMonths: number };
  taken: number;
  coaches: string[];
}

export interface SessionBooking {
  bookingId: string;
  status: CompBookingStatus;
  childId: string;
  code: string;
  name: string;
  enrolmentId: string;
  /** The location of the kid's own batch. */
  fromCenter?: string;
}

/** Persistence of compensation credits and bookings. Services depend on this interface, not on Prisma. */
/** Counts for one centre; no kid is named (Super Coach oversight). */
export interface CompensationCenterSummary {
  /** Unspent, unexpired credits earned in this centre's classes. */
  pendingAllocations: number;
  /** Upcoming, not cancelled compensation slots here with a free seat. */
  availableSlots: number;
  /** Upcoming confirmed make-up bookings here, plus live slot allocations. */
  scheduled: number;
  /** Make-up bookings here the kid attended. */
  completed: number;
}

export interface CompensationRepository {
  centerSummary(centerId: string, today: string): Promise<CompensationCenterSummary>;
  creditOfAttendance(attendanceId: string): Promise<{ id: string; status: CompCreditStatus } | null>;
  createCredit(input: { childId: string; enrolmentId: string; attendanceId: string; expiresOn: string }): Promise<void>;
  /** Moves a credit from one of `from` to `to`; false when it was in another state. */
  setCreditStatus(id: string, from: CompCreditStatus[], to: CompCreditStatus): Promise<boolean>;
  /** Locks the enrolment (CP-13): how many credits it may still earn (null = no limit, no plan) and how long they last. */
  allowance(enrolmentId: string): Promise<{ left: number | null; expiresOn: string }>;
  /** The kid's earliest missed regular class that has no credit, because the plan's limit was reached. */
  uncreditedAbsence(enrolmentId: string): Promise<{ id: string; childId: string; enrolmentId: string } | null>;
  /** `status` is the status as of `today`: an AVAILABLE credit past its expiry counts as EXPIRED. */
  listCredits(filter: { childId?: string | undefined; status?: CompCreditStatus | undefined; today: string; page: number; limit: number }): Promise<{ items: CreditView[]; total: number }>;
  /** Credits the kid can spend today, the one that expires first at the front. */
  spendable(childId: string, today: string): Promise<Array<{ id: string; enrolmentId: string; expiresOn: string }>>;

  child(id: string): Promise<(KidRef & { dob: string }) | null>;
  /** The kid's renewed packs that have not started (CP-14). */
  renewedPacks(childId: string, today: string): Promise<RenewedPack[]>;
  setPackStart(enrolmentId: string, startDate: string): Promise<void>;
  /** True when the kid has a live or unpaid enrolment in the batch covering the date (they attend that session anyway). */
  onRegularRoster(childId: string, batchId: string, date: string): Promise<boolean>;
  /** The kid's own classes and booked compensation classes in these dates (for time clashes). */
  busy(childId: string, from: string, to: string, exceptBookingId?: string): Promise<Array<{ sessionId: string; startAt: Date; endAt: Date }>>;
  candidates(range: { minStart: Date; maxDate: string }): Promise<Candidate[]>;
  candidate(sessionId: string): Promise<Candidate | null>;

  createBooking(input: { creditId: string; childId: string; sessionId: string; movedEnrolmentId: string | null; by: string }): Promise<string>;
  findBooking(id: string): Promise<BookingRecord | null>;
  liveBooking(childId: string, sessionId: string): Promise<boolean>;
  setBookingStatus(id: string, from: CompBookingStatus[], to: CompBookingStatus, cancelReason?: string | null): Promise<boolean>;
  creditOfBooking(bookingId: string): Promise<{ id: string; expiresOn: string } | null>;
  listBookings(filter: { childId?: string | undefined; centerId?: string | undefined; status?: CompBookingStatus | undefined; from?: string | undefined; to?: string | undefined; page: number; limit: number }): Promise<{ items: BookingView[]; total: number }>;
  /** Kids booked into a session (cancelled ones excluded), for its roster. */
  forSession(sessionId: string): Promise<SessionBooking[]>;
  bookingOf(childId: string, sessionId: string): Promise<{ id: string; status: CompBookingStatus } | null>;
}

export class PrismaCompensationRepository implements CompensationRepository {
  constructor(private readonly db: DbClient) {}

  async centerSummary(centerId: string, today: string): Promise<CompensationCenterSummary> {
    const day = isoToDate(today);
    const atCenter = { batch: { centerId } };
    const [pendingAllocations, slots, upcomingBookings, slotAllocations, completed] = await Promise.all([
      this.db.compensationCredit.count({ where: { status: 'AVAILABLE', expiresOn: { gte: day }, sourceAttendance: { session: atCenter } } }),
      this.db.compensationSlot.findMany({
        where: { centerId, cancelledAt: null, slotDate: { gte: day } },
        select: { capacity: true, _count: { select: { bookings: { where: { releasedAt: null } } } } },
      }),
      this.db.compensationBooking.count({ where: { status: 'CONFIRMED', targetSession: { ...atCenter, sessionDate: { gte: day } } } }),
      this.db.compensationSlotBooking.count({ where: { releasedAt: null, slot: { centerId, cancelledAt: null, slotDate: { gte: day } } } }),
      this.db.compensationBooking.count({ where: { status: 'ATTENDED', targetSession: atCenter } }),
    ]);
    return {
      pendingAllocations,
      availableSlots: slots.filter((s) => s._count.bookings < s.capacity).length,
      scheduled: upcomingBookings + slotAllocations,
      completed,
    };
  }

  creditOfAttendance(attendanceId: string) {
    return this.db.compensationCredit.findUnique({ where: { sourceAttendanceId: attendanceId }, select: { id: true, status: true } });
  }

  async createCredit(i: { childId: string; enrolmentId: string; attendanceId: string; expiresOn: string }): Promise<void> {
    await this.db.compensationCredit.create({ data: { childId: i.childId, enrolmentId: i.enrolmentId, sourceAttendanceId: i.attendanceId, expiresOn: isoToDate(i.expiresOn) } });
  }

  async setCreditStatus(id: string, from: CompCreditStatus[], to: CompCreditStatus): Promise<boolean> {
    return (await this.db.compensationCredit.updateMany({ where: { id, status: { in: from } }, data: { status: to } })).count === 1;
  }

  async allowance(enrolmentId: string): Promise<{ left: number | null; expiresOn: string }> {
    // NO KEY: a mark being saved for another class of the kid already holds a key share on this row.
    await this.db.$queryRaw`SELECT 1 FROM enrolments WHERE id = ${enrolmentId}::uuid FOR NO KEY UPDATE`;
    const [e, earned] = await Promise.all([
      this.db.enrolment.findUniqueOrThrow({ where: { id: enrolmentId }, select: { endDate: true, plan: { select: { paidWeeks: true, extraWeeks: true, compensationAllowed: true } }, program: { select: { sessionsPerWeek: true } } } }),
      this.db.compensationCredit.count({ where: { enrolmentId, status: { not: 'VOID' } } }),
    ]);
    return {
      left: e.plan ? Math.max(0, planClasses(e.plan, e.program.sessionsPerWeek).compensation - earned) : null,
      expiresOn: addDays(dateToIso(e.endDate), (e.plan?.extraWeeks ?? 0) * 7),
    };
  }

  async uncreditedAbsence(enrolmentId: string): Promise<{ id: string; childId: string; enrolmentId: string } | null> {
    const [row] = await this.db.$queryRaw<Array<{ id: string; childId: string; enrolmentId: string }>>`
      SELECT a.id, a.child_id AS "childId", a.enrolment_id AS "enrolmentId" FROM attendance a JOIN sessions s ON s.id = a.session_id
      WHERE a.enrolment_id = ${enrolmentId}::uuid AND a.status = 'ABSENT' AND a.approval_status = 'APPROVED'
        AND NOT EXISTS (SELECT 1 FROM compensation_credits c WHERE c.source_attendance_id = a.id AND c.status <> 'VOID')
        AND NOT EXISTS (SELECT 1 FROM compensation_bookings b WHERE b.target_session_id = a.session_id AND b.child_id = a.child_id AND b.status <> 'CANCELLED')
      ORDER BY s.start_at LIMIT 1`;
    return row ?? null;
  }

  async listCredits(f: { childId?: string | undefined; status?: CompCreditStatus | undefined; today: string; page: number; limit: number }): Promise<{ items: CreditView[]; total: number }> {
    const today = isoToDate(f.today);
    const where = {
      ...(f.childId ? { childId: f.childId } : {}),
      ...(f.status === 'AVAILABLE'
        ? { status: 'AVAILABLE' as const, expiresOn: { gte: today } }
        : f.status === 'EXPIRED'
          ? { OR: [{ status: 'EXPIRED' as const }, { status: 'AVAILABLE' as const, expiresOn: { lt: today } }] }
          : f.status ? { status: f.status } : {}),
    };
    const total = await this.db.compensationCredit.count({ where });
    const rows = await this.db.compensationCredit.findMany({
      where,
      include: {
        child: { select: { id: true, code: true, firstName: true, lastName: true } },
        sourceAttendance: { select: { session: { select: { id: true, sessionDate: true, batch: { select: { name: true } } } } } },
      },
      orderBy: [{ expiresOn: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      skip: (f.page - 1) * f.limit,
      take: f.limit,
    });
    return { total, items: rows.map((r) => ({
      id: r.id, status: r.status, expiresOn: dateToIso(r.expiresOn), createdAt: r.createdAt,
      child: { id: r.child.id, code: r.child.code, name: fullName(r.child) },
      missed: { sessionId: r.sourceAttendance.session.id, sessionDate: dateToIso(r.sourceAttendance.session.sessionDate), batchName: r.sourceAttendance.session.batch.name },
    })) };
  }

  async spendable(childId: string, today: string) {
    const rows = await this.db.compensationCredit.findMany({ where: { childId, status: 'AVAILABLE', expiresOn: { gte: isoToDate(today) } }, orderBy: [{ expiresOn: 'asc' }, { createdAt: 'asc' }] });
    return rows.map((r) => ({ id: r.id, enrolmentId: r.enrolmentId, expiresOn: dateToIso(r.expiresOn) }));
  }

  async child(id: string) {
    const c = await this.db.child.findUnique({ where: { id }, select: { id: true, code: true, firstName: true, lastName: true, dob: true } });
    return c ? { id: c.id, code: c.code, name: fullName(c), dob: dateToIso(c.dob) } : null;
  }

  async renewedPacks(childId: string, today: string): Promise<RenewedPack[]> {
    const rows = await this.db.enrolment.findMany({
      where: { childId, status: { in: ['ACTIVE', 'PENDING'] }, renewalOfId: { not: null }, firstSessionDate: { gt: isoToDate(today) } },
      select: { id: true, batchId: true, status: true, startDate: true, firstSessionDate: true },
    });
    return rows.map((r) => ({ ...r, startDate: dateToIso(r.startDate), firstSessionDate: dateToIso(r.firstSessionDate) }));
  }

  async setPackStart(enrolmentId: string, startDate: string): Promise<void> {
    // A start after the first class is not allowed; the calendar works out the real dates next.
    await this.db.$executeRaw`UPDATE enrolments SET start_date = ${startDate}::date, first_session_date = GREATEST(first_session_date, ${startDate}::date),
      base_end_date = GREATEST(base_end_date, ${startDate}::date), end_date = GREATEST(end_date, ${startDate}::date), updated_at = now() WHERE id = ${enrolmentId}::uuid`;
  }

  async onRegularRoster(childId: string, batchId: string, date: string): Promise<boolean> {
    const d = isoToDate(date);
    return (await this.db.enrolment.count({ where: { childId, batchId, status: { in: ['ACTIVE', 'PENDING'] }, startDate: { lte: d }, endDate: { gte: d } } })) > 0;
  }

  async busy(childId: string, from: string, to: string, exceptBookingId?: string) {
    const live = await this.db.enrolment.findMany({ where: { childId, status: { in: ['ACTIVE', 'PENDING'] }, startDate: { lte: isoToDate(to) }, endDate: { gte: isoToDate(from) } }, select: { batchId: true, startDate: true, endDate: true } });
    const [own, booked, moves] = await Promise.all([
      this.db.session.findMany({
        where: { status: 'SCHEDULED', sessionDate: { gte: isoToDate(from), lte: isoToDate(to) }, OR: live.map((e) => ({ batchId: e.batchId, sessionDate: { gte: e.startDate, lte: e.endDate } })) },
        select: { id: true, startAt: true, endAt: true },
      }),
      this.db.compensationBooking.findMany({
        where: { childId, status: { not: 'CANCELLED' }, ...(exceptBookingId ? { id: { not: exceptBookingId } } : {}), targetSession: { status: 'SCHEDULED', sessionDate: { gte: isoToDate(from), lte: isoToDate(to) } } },
        select: { targetSession: { select: { id: true, startAt: true, endAt: true } } },
      }),
      this.db.classMove.findMany({ where: { ...LIVE_MOVE, childId }, select: { fromSessionId: true, toSession: { select: { id: true, startAt: true, endAt: true } } } }),
    ]);
    const left = new Set(moves.map((m) => m.fromSessionId));
    return [...own.filter((s) => !left.has(s.id)), ...booked.map((b) => b.targetSession), ...moves.map((m) => m.toSession)].map((s) => ({ sessionId: s.id, startAt: s.startAt, endAt: s.endAt }));
  }

  private async toCandidates(rows: Array<{ id: string; sessionDate: Date; startAt: Date; endAt: Date; assignments: CoachNames; batch: { id: string; name: string; capacity: number; center: { id: string; name: string }; program: { id: string; name: string; minAgeMonths: number; maxAgeMonths: number } } }>): Promise<Candidate[]> {
    if (rows.length === 0) return [];
    const batchIds = [...new Set(rows.map((r) => r.batch.id))];
    const sessionIds = rows.map((r) => r.id);
    const [enrolments, bookings, moves] = await Promise.all([
      this.db.enrolment.findMany({ where: { batchId: { in: batchIds }, status: 'ACTIVE' }, select: { batchId: true, startDate: true, endDate: true } }),
      this.db.compensationBooking.groupBy({ by: ['targetSessionId'], where: { targetSessionId: { in: sessionIds }, status: { not: 'CANCELLED' } }, _count: true }),
      this.db.classMove.findMany({ where: { ...LIVE_MOVE, OR: [{ fromSessionId: { in: sessionIds } }, { toSessionId: { in: sessionIds } }] }, select: { fromSessionId: true, toSessionId: true } }),
    ]);
    const movedSeats = (id: string) => moves.filter((m) => m.toSessionId === id).length - moves.filter((m) => m.fromSessionId === id).length;
    const booked = new Map(bookings.map((b) => [b.targetSessionId, b._count]));
    return rows.map((r) => ({
      sessionId: r.id, sessionDate: dateToIso(r.sessionDate), startAt: r.startAt, endAt: r.endAt,
      batch: { id: r.batch.id, name: r.batch.name, capacity: r.batch.capacity },
      center: r.batch.center, program: r.batch.program, coaches: coachNames(r.assignments),
      taken: enrolments.filter((e) => e.batchId === r.batch.id && e.startDate <= r.sessionDate && e.endDate >= r.sessionDate).length + (booked.get(r.id) ?? 0) + movedSeats(r.id),
    }));
  }

  private readonly sessionSelect = {
    id: true, sessionDate: true, startAt: true, endAt: true, assignments: activeCoaches,
    batch: { select: { id: true, name: true, capacity: true, center: { select: { id: true, name: true } }, program: { select: { id: true, name: true, minAgeMonths: true, maxAgeMonths: true } } } },
  } as const;

  async candidates({ minStart, maxDate }: { minStart: Date; maxDate: string }): Promise<Candidate[]> {
    const rows = await this.db.session.findMany({
      where: { status: 'SCHEDULED', startAt: { gte: minStart }, sessionDate: { lte: isoToDate(maxDate) }, batch: { status: 'ACTIVE' } },
      select: this.sessionSelect,
      orderBy: { startAt: 'asc' },
      take: 2000,
    });
    return this.toCandidates(rows);
  }

  async candidate(sessionId: string): Promise<Candidate | null> {
    const row = await this.db.session.findFirst({ where: { id: sessionId, status: 'SCHEDULED', batch: { status: 'ACTIVE' } }, select: this.sessionSelect });
    return row ? (await this.toCandidates([row]))[0]! : null;
  }

  async createBooking(i: { creditId: string; childId: string; sessionId: string; movedEnrolmentId: string | null; by: string }): Promise<string> {
    return (await this.db.compensationBooking.create({ data: { creditId: i.creditId, childId: i.childId, targetSessionId: i.sessionId, movedEnrolmentId: i.movedEnrolmentId, createdBy: i.by }, select: { id: true } })).id;
  }

  async findBooking(id: string): Promise<BookingRecord | null> {
    const b = await this.db.compensationBooking.findUnique({ where: { id }, include: { targetSession: { select: { startAt: true, status: true, sessionDate: true, batchId: true } } } });
    return b ? { id: b.id, creditId: b.creditId, childId: b.childId, sessionId: b.targetSessionId, status: b.status, sessionStartAt: b.targetSession.startAt, sessionStatus: b.targetSession.status, sessionDate: dateToIso(b.targetSession.sessionDate), batchId: b.targetSession.batchId, movedEnrolmentId: b.movedEnrolmentId } : null;
  }

  async liveBooking(childId: string, sessionId: string): Promise<boolean> {
    return (await this.db.compensationBooking.count({ where: { childId, targetSessionId: sessionId, status: { not: 'CANCELLED' } } })) > 0;
  }

  async setBookingStatus(id: string, from: CompBookingStatus[], to: CompBookingStatus, cancelReason?: string | null): Promise<boolean> {
    return (await this.db.compensationBooking.updateMany({ where: { id, status: { in: from } }, data: { status: to, ...(cancelReason !== undefined ? { cancelReason } : {}) } })).count === 1;
  }

  async creditOfBooking(bookingId: string) {
    const b = await this.db.compensationBooking.findUnique({ where: { id: bookingId }, select: { credit: { select: { id: true, expiresOn: true } } } });
    return b ? { id: b.credit.id, expiresOn: dateToIso(b.credit.expiresOn) } : null;
  }

  async listBookings(f: { childId?: string | undefined; centerId?: string | undefined; status?: CompBookingStatus | undefined; from?: string | undefined; to?: string | undefined; page: number; limit: number }): Promise<{ items: BookingView[]; total: number }> {
    const where = {
      ...(f.childId ? { childId: f.childId } : {}),
      ...(f.status ? { status: f.status } : {}),
      targetSession: {
        ...(f.centerId ? { batch: { centerId: f.centerId } } : {}),
        ...(f.from || f.to ? { sessionDate: { ...(f.from ? { gte: isoToDate(f.from) } : {}), ...(f.to ? { lte: isoToDate(f.to) } : {}) } } : {}),
      },
    };
    const total = await this.db.compensationBooking.count({ where });
    const rows = await this.db.compensationBooking.findMany({
      where,
      include: {
        child: { select: { id: true, code: true, firstName: true, lastName: true } },
        credit: { select: { sourceAttendance: { select: { session: { select: { sessionDate: true, batch: { select: { name: true } } } } } } } },
        targetSession: { select: { id: true, status: true, sessionDate: true, startAt: true, endAt: true, assignments: activeCoaches, batch: { select: { id: true, name: true, center: { select: { id: true, name: true } }, program: { select: { id: true, name: true } } } } } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (f.page - 1) * f.limit,
      take: f.limit,
    });
    return { total, items: rows.map((b) => ({
      id: b.id, status: b.status, cancelReason: b.cancelReason, createdAt: b.createdAt,
      child: { id: b.child.id, code: b.child.code, name: fullName(b.child) },
      missed: { sessionDate: dateToIso(b.credit.sourceAttendance.session.sessionDate), batchName: b.credit.sourceAttendance.session.batch.name },
      session: { id: b.targetSession.id, status: b.targetSession.status, coaches: coachNames(b.targetSession.assignments), sessionDate: dateToIso(b.targetSession.sessionDate), startAt: b.targetSession.startAt, endAt: b.targetSession.endAt, batch: { id: b.targetSession.batch.id, name: b.targetSession.batch.name }, center: b.targetSession.batch.center, program: b.targetSession.batch.program },
    })) };
  }

  async forSession(sessionId: string): Promise<SessionBooking[]> {
    const rows = await this.db.compensationBooking.findMany({
      where: { targetSessionId: sessionId, status: { not: 'CANCELLED' } },
      include: { child: { select: { id: true, code: true, firstName: true, lastName: true } }, credit: { select: { enrolmentId: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const packs = await this.db.enrolment.findMany({ where: { id: { in: rows.map((b) => b.credit.enrolmentId) } }, select: { id: true, batch: { select: { center: { select: { name: true } } } } } });
    const home = new Map(packs.map((e) => [e.id, e.batch.center.name]));
    return rows.map((b) => ({ bookingId: b.id, status: b.status, childId: b.child.id, code: b.child.code, name: fullName(b.child), enrolmentId: b.credit.enrolmentId, fromCenter: home.get(b.credit.enrolmentId) }));
  }

  async bookingOf(childId: string, sessionId: string) {
    return this.db.compensationBooking.findFirst({ where: { childId, targetSessionId: sessionId, status: { not: 'CANCELLED' } }, select: { id: true, status: true } });
  }
}
