import { Prisma, type DemoBookedVia, type DemoStatus } from '@prisma/client';
import type { Page, PaginationQuery } from '../../core/pagination.js';
import type { DbClient } from '../../lib/prisma.js';
import { dateToIso, isoToDate } from '../../lib/time-ist.js';

export interface DemoBooking {
  id: string;
  /** `DEMO-0001` */
  code: string;
  leadId: string;
  parentName: string;
  phoneE164: string;
  coachId: string | null;
  coachName: string | null;
  /** D-11: the coaches (users) this demo reaches, as the classes stand now: a replaced coach is already swapped. */
  classCoaches: { id: string; fullName: string }[];
  /** Times the booking was moved to another slot (D-03). */
  rescheduleCount: number;
  centerId: string;
  centerName: string;
  programId: string;
  programName: string;
  sessionId: string | null;
  /** IST calendar date, `YYYY-MM-DD`. */
  demoDate: string;
  /** `HH:MM`, IST. */
  startTime: string;
  childName: string;
  childAgeMonths: number;
  status: DemoStatus;
  bookedVia: DemoBookedVia;
  cancelReason: string | null;
  markedBy: string | null;
  markedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewDemo {
  code: string;
  leadId: string;
  centerId: string;
  programId: string;
  demoDate: string;
  startTime: string;
  childName: string;
  childAgeMonths: number;
  bookedVia: DemoBookedVia;
  createdBy: string | null;
}

export interface DemoSlot {
  centerId: string;
  programId: string;
  demoDate: string;
  startTime: string;
}

export interface DemoFilter extends PaginationQuery {
  centerId?: string | undefined;
  programId?: string | undefined;
  status?: DemoStatus | undefined;
  leadId?: string | undefined;
  /** Only the demos of this user: given to them, or in a class they take (D-11). */
  coachId?: string | undefined;
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
}

export interface DemoTransition {
  status: DemoStatus;
  cancelReason?: string | null;
  markedBy?: string | null;
  markedAt?: Date | null;
}

/** One upcoming class of an active batch: a time a parent can come and try the program. */
export interface DemoOpening {
  /** IST calendar date, `YYYY-MM-DD`. */
  date: string;
  /** `HH:MM`, IST. */
  startTime: string;
  endTime: string;
  batchId: string;
  batchName: string;
  /** Batch capacity minus its active enrolments (never below 0). */
  seatsLeft: number;
}

export interface DemoRepository {
  /** SCHEDULED classes of ACTIVE batches of this centre and program that start after `after`, up to `toDate` (IST). */
  openings(filter: { centerId: string; programId: string; after: Date; toDate: string }): Promise<DemoOpening[]>;
  list(filter: DemoFilter): Promise<Page<DemoBooking>>;
  findById(id: string): Promise<DemoBooking | null>;
  listByLead(leadId: string): Promise<DemoBooking[]>;
  findLiveForLead(leadId: string): Promise<DemoBooking | null>;
  create(input: NewDemo): Promise<DemoBooking>;
  nextSequence(name: string): Promise<number>;
  /** Moves a demo only if it is currently in one of `from` (D-08). Returns null when nobody matched. */
  transition(id: string, from: readonly DemoStatus[], change: DemoTransition): Promise<DemoBooking | null>;
  /** D-03: gives a demo a new slot in place and books it again. Only from the statuses in `from`; null when it moved meanwhile. */
  reschedule(id: string, slot: DemoSlot, from: readonly DemoStatus[]): Promise<DemoBooking | null>;
  /** Sets or clears the coach of a demo that is still booked. Returns null when it is no longer booked. */
  setCoach(id: string, coachId: string | null): Promise<DemoBooking | null>;
  /** Demos still booked for this coach from `fromDate` on (a coach with some cannot be deactivated, C-07). */
  countBookedForCoach(coachId: string, fromDate: string): Promise<number>;
}

const include = {
  lead: { select: { parentName: true, phoneE164: true } },
  coach: { select: { fullName: true } },
  center: { select: { name: true } },
  program: { select: { name: true } },
} as const;
type DemoRow = Prisma.DemoBookingGetPayload<{ include: typeof include }>;

function toDemo(row: DemoRow, classCoaches: DemoBooking['classCoaches']): DemoBooking {
  const { lead, coach, center, program, demoDate, ...rest } = row;
  return {
    ...rest,
    demoDate: dateToIso(demoDate),
    parentName: lead.parentName,
    phoneE164: lead.phoneE164,
    coachName: coach?.fullName ?? null,
    classCoaches,
    centerName: center.name,
    programName: program.name,
  };
}

/** The class a demo joins: same centre, program, day and start time (IST), and it takes place. */
// A coach on approved leave at the demo time is not coming (a half day covers the morning or the rest).
const NOT_ON_LEAVE = Prisma.sql`NOT EXISTS (SELECT 1 FROM coach_leaves l WHERE l.coach_id = c.id AND l.status = 'APPROVED'
  AND d.demo_date BETWEEN l.date_from AND l.date_to AND (l.leave_type = 'FULL_DAY' OR (l.half = 'MORNING') = (d.start_time < '12:00')))`;

const CLASS_OF_DEMO = Prisma.sql`
  sessions s
  JOIN batches b ON b.id = s.batch_id AND b.center_id = d.center_id AND b.program_id = d.program_id
  JOIN coach_assignments a ON a.session_id = s.id AND a.status = 'ACTIVE'
  JOIN coaches c ON c.id = a.coach_id
  JOIN users u ON u.id = c.user_id
  WHERE s.session_date = d.demo_date AND s.status IN ('SCHEDULED', 'COMPLETED')
    AND to_char(s.start_at AT TIME ZONE 'Asia/Kolkata', 'HH24:MI') = d.start_time
    AND ${NOT_ON_LEAVE}`;

/**
 * The coaches a demo reaches: those of its class. When no class with a coach matches it, the coaches who take
 * classes at that centre within 30 days of the demo day, so it is never left with nobody at the location.
 */
const DEMO_COACHES = Prisma.sql`(
  SELECT d.id AS demo_id, x.id, x.full_name FROM demo_bookings d CROSS JOIN LATERAL (SELECT u.id, u.full_name FROM ${CLASS_OF_DEMO}) x
  UNION
  SELECT d.id, u.id, u.full_name FROM demo_bookings d
  JOIN batches b ON b.center_id = d.center_id
  JOIN sessions s ON s.batch_id = b.id AND s.status IN ('SCHEDULED', 'COMPLETED') AND s.session_date BETWEEN d.demo_date - 30 AND d.demo_date + 30
  JOIN coach_assignments a ON a.session_id = s.id AND a.status = 'ACTIVE'
  JOIN coaches c ON c.id = a.coach_id
  JOIN users u ON u.id = c.user_id
  WHERE NOT EXISTS (SELECT 1 FROM ${CLASS_OF_DEMO}) AND ${NOT_ON_LEAVE}
) AS dc`;

export class PrismaDemoRepository implements DemoRepository {
  constructor(private readonly db: DbClient) {}

  private async withCoaches(rows: DemoRow[]): Promise<DemoBooking[]> {
    if (rows.length === 0) return [];
    const found = await this.db.$queryRaw<{ demoId: string; id: string; fullName: string }[]>`
      SELECT dc.demo_id AS "demoId", dc.id, dc.full_name AS "fullName" FROM ${DEMO_COACHES}
      WHERE dc.demo_id IN (${Prisma.join(rows.map((r) => Prisma.sql`${r.id}::uuid`))}) ORDER BY dc.full_name`;
    return rows.map((row) => toDemo(row, found.filter((f) => f.demoId === row.id).map(({ id, fullName }) => ({ id, fullName }))));
  }

  private async withCoach(row: DemoRow): Promise<DemoBooking> {
    return (await this.withCoaches([row]))[0]!;
  }

  async list({ page, limit, centerId, programId, status, leadId, coachId, dateFrom, dateTo }: DemoFilter): Promise<Page<DemoBooking>> {
    const inTheirClasses = coachId
      ? await this.db.$queryRaw<{ id: string }[]>`SELECT DISTINCT dc.demo_id AS id FROM ${DEMO_COACHES} WHERE dc.id = ${coachId}::uuid`
      : [];
    const where: Prisma.DemoBookingWhereInput = {
      ...(coachId ? { OR: [{ coachId }, { id: { in: inTheirClasses.map((d) => d.id) } }] } : {}),
      ...(centerId ? { centerId } : {}),
      ...(programId ? { programId } : {}),
      ...(status ? { status } : {}),
      ...(leadId ? { leadId } : {}),
      ...(dateFrom || dateTo
        ? { demoDate: { ...(dateFrom ? { gte: isoToDate(dateFrom) } : {}), ...(dateTo ? { lte: isoToDate(dateTo) } : {}) } }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.demoBooking.findMany({
        where,
        include,
        orderBy: [{ demoDate: 'desc' }, { startTime: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.db.demoBooking.count({ where }),
    ]);
    return { items: await this.withCoaches(rows), total, page, limit };
  }

  async nextSequence(name: string): Promise<number> {
    const rows = await this.db.$queryRaw<{ value: number }[]>`
      INSERT INTO id_sequences (name, value) VALUES (${name}, 1)
      ON CONFLICT (name) DO UPDATE SET value = id_sequences.value + 1
      RETURNING value`;
    return rows[0]!.value;
  }

  async findById(id: string): Promise<DemoBooking | null> {
    const row = await this.db.demoBooking.findUnique({ where: { id }, include });
    return row ? this.withCoach(row) : null;
  }

  async openings({ centerId, programId, after, toDate }: { centerId: string; programId: string; after: Date; toDate: string }): Promise<DemoOpening[]> {
    const sessions = await this.db.session.findMany({
      where: { status: 'SCHEDULED', startAt: { gt: after }, sessionDate: { lte: isoToDate(toDate) }, batch: { centerId, programId, status: 'ACTIVE' } },
      select: { sessionDate: true, startAt: true, endAt: true, batch: { select: { id: true, name: true, capacity: true } } },
      orderBy: { startAt: 'asc' },
    });
    const batchIds = [...new Set(sessions.map((s) => s.batch.id))];
    const enrolled = batchIds.length
      ? await this.db.enrolment.groupBy({ by: ['batchId'], where: { batchId: { in: batchIds }, status: 'ACTIVE' }, _count: { _all: true } })
      : [];
    const taken = new Map(enrolled.map((e) => [e.batchId, e._count._all]));
    const istTime = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(11, 16); // IST = UTC+5:30, no daylight saving
    return sessions.map((s) => ({
      date: dateToIso(s.sessionDate),
      startTime: istTime(s.startAt),
      endTime: istTime(s.endAt),
      batchId: s.batch.id,
      batchName: s.batch.name,
      seatsLeft: Math.max(0, s.batch.capacity - (taken.get(s.batch.id) ?? 0)),
    }));
  }

  async listByLead(leadId: string): Promise<DemoBooking[]> {
    const rows = await this.db.demoBooking.findMany({ where: { leadId }, include, orderBy: { createdAt: 'desc' } });
    return this.withCoaches(rows);
  }

  async findLiveForLead(leadId: string): Promise<DemoBooking | null> {
    const row = await this.db.demoBooking.findFirst({ where: { leadId, status: 'BOOKED' }, include });
    return row ? this.withCoach(row) : null;
  }

  async create(input: NewDemo): Promise<DemoBooking> {
    const row = await this.db.demoBooking.create({
      data: {
        code: input.code,
        leadId: input.leadId,
        centerId: input.centerId,
        programId: input.programId,
        demoDate: isoToDate(input.demoDate),
        startTime: input.startTime,
        childName: input.childName,
        childAgeMonths: input.childAgeMonths,
        bookedVia: input.bookedVia,
        createdBy: input.createdBy,
      },
      include,
    });
    return this.withCoach(row);
  }

  async reschedule(id: string, slot: DemoSlot, from: readonly DemoStatus[]): Promise<DemoBooking | null> {
    const { count } = await this.db.demoBooking.updateMany({
      where: { id, status: { in: [...from] } },
      data: {
        status: 'BOOKED', centerId: slot.centerId, programId: slot.programId, demoDate: isoToDate(slot.demoDate), startTime: slot.startTime,
        sessionId: null, coachId: null, cancelReason: null, markedBy: null, markedAt: null, rescheduleCount: { increment: 1 },
      },
    });
    return count === 0 ? null : this.findById(id);
  }

  countBookedForCoach(coachId: string, fromDate: string): Promise<number> {
    return this.db.demoBooking.count({ where: { coachId, status: 'BOOKED', demoDate: { gte: isoToDate(fromDate) } } });
  }

  async setCoach(id: string, coachId: string | null): Promise<DemoBooking | null> {
    const { count } = await this.db.demoBooking.updateMany({ where: { id, status: 'BOOKED' }, data: { coachId } });
    return count === 0 ? null : this.findById(id);
  }

  async transition(id: string, from: readonly DemoStatus[], change: DemoTransition): Promise<DemoBooking | null> {
    const { count } = await this.db.demoBooking.updateMany({
      where: { id, status: { in: [...from] } },
      data: {
        status: change.status,
        ...(change.cancelReason !== undefined ? { cancelReason: change.cancelReason } : {}),
        ...(change.markedBy !== undefined ? { markedBy: change.markedBy } : {}),
        ...(change.markedAt !== undefined ? { markedAt: change.markedAt } : {}),
      },
    });
    return count === 0 ? null : this.findById(id);
  }
}
