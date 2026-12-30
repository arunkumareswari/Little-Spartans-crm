import type { Prisma } from '@prisma/client';
import { dateToIso, isoToDate } from '../../lib/time-ist.js';
import type { DbClient } from '../../lib/prisma.js';
import type { NewSession, SessionRecord, SessionStatus, SessionView, SessionWithCentre } from './scheduling.types.js';

export interface SessionListFilter {
  from: string;
  to: string;
  centerId?: string | undefined;
  batchId?: string | undefined;
  programId?: string | undefined;
  status?: SessionStatus | undefined;
}

export interface CancelDetails {
  reason: string;
  at: Date;
  by: string;
  compCreditGranted: boolean;
}

export interface SessionRepository {
  createMany(rows: NewSession[]): Promise<number>;
  create(row: NewSession): Promise<SessionRecord>;
  findById(id: string): Promise<SessionWithCentre | null>;
  findViewById(id: string): Promise<(SessionView & { rescheduledToId: string | null; rescheduledFromId: string | null }) | null>;
  list(filter: SessionListFilter): Promise<SessionView[]>;
  /** REGULAR sessions of a batch after `afterDate` that are still SCHEDULED or HOLIDAY (S-30). */
  futureRegularOpen(batchId: string, afterDate: string): Promise<SessionRecord[]>;
  updateTimes(id: string, startAt: Date, endAt: Date): Promise<void>;
  deleteMany(ids: string[]): Promise<void>;
  cancel(id: string, details: CancelDetails): Promise<SessionRecord>;
  cancelMany(ids: string[], details: CancelDetails): Promise<void>;
  markRescheduled(id: string, toSessionId: string): Promise<void>;
  /** SCHEDULED sessions in a date range for batches in scope (S-42). */
  scheduledInRange(range: { from: string; to: string }, scope: { centerId?: string | null; batchId?: string | null }): Promise<SessionWithCentre[]>;
  /** Sessions currently marked HOLIDAY by this holiday, from `fromDate` on (S-44). */
  withHoliday(holidayId: string, fromDate: string): Promise<SessionWithCentre[]>;
  setHoliday(ids: string[], holidayId: string): Promise<void>;
  clearHoliday(ids: string[]): Promise<void>;
  /** Remembers which holiday moved these classes to another date (they stay RESCHEDULED). */
  tagHoliday(ids: string[], holidayId: string): Promise<void>;
  movedByHoliday(holidayId: string): Promise<SessionWithCentre[]>;
  /** Undoes a move: the class is held on its own date again. */
  restoreMoved(id: string): Promise<void>;
  /** True when another SCHEDULED session of the batch overlaps the interval (S-52). */
  overlapsInBatch(batchId: string, startAt: Date, endAt: Date, excludeId?: string): Promise<boolean>;
}

const recordSelect = {
  id: true, batchId: true, origin: true, occurrenceDate: true, sessionDate: true, startAt: true, endAt: true, status: true,
  holidayId: true, rescheduledToSessionId: true, cancelReason: true, compCreditGranted: true, cancelledAt: true,
} as const satisfies Prisma.SessionSelect;

type RecordRow = Prisma.SessionGetPayload<{ select: typeof recordSelect }>;

export function toSessionRecord(row: RecordRow): SessionRecord {
  return {
    ...row,
    occurrenceDate: row.occurrenceDate ? dateToIso(row.occurrenceDate) : null,
    sessionDate: dateToIso(row.sessionDate),
  };
}

const withCentreSelect = { ...recordSelect, batch: { select: { centerId: true } } } as const satisfies Prisma.SessionSelect;
const toWithCentre = (row: Prisma.SessionGetPayload<{ select: typeof withCentreSelect }>): SessionWithCentre => {
  const { batch, ...rest } = row;
  return { ...toSessionRecord(rest), centerId: batch.centerId };
};

const viewSelect = {
  ...recordSelect,
  batch: { select: { id: true, name: true, center: { select: { id: true, name: true } }, program: { select: { id: true, name: true } } } },
  holiday: { select: { id: true, reason: true, note: true } },
  rescheduledFrom: { select: { id: true } },
} as const satisfies Prisma.SessionSelect;

function toView(row: Prisma.SessionGetPayload<{ select: typeof viewSelect }>) {
  const { batch, holiday, rescheduledFrom, ...rest } = row;
  return {
    ...toSessionRecord(rest),
    batch: { id: batch.id, name: batch.name },
    center: batch.center,
    program: batch.program,
    holiday,
    rescheduledToId: rest.rescheduledToSessionId,
    rescheduledFromId: rescheduledFrom?.id ?? null,
  };
}

export class PrismaSessionRepository implements SessionRepository {
  constructor(private readonly db: DbClient) {}

  async createMany(rows: NewSession[]): Promise<number> {
    if (rows.length === 0) return 0;
    const result = await this.db.session.createMany({
      data: rows.map((r) => ({
        ...r,
        occurrenceDate: r.occurrenceDate ? isoToDate(r.occurrenceDate) : null,
        sessionDate: isoToDate(r.sessionDate),
      })),
      skipDuplicates: true,
    });
    return result.count;
  }

  async create(row: NewSession): Promise<SessionRecord> {
    const created = await this.db.session.create({
      data: { ...row, occurrenceDate: row.occurrenceDate ? isoToDate(row.occurrenceDate) : null, sessionDate: isoToDate(row.sessionDate) },
      select: recordSelect,
    });
    return toSessionRecord(created);
  }

  async findById(id: string): Promise<SessionWithCentre | null> {
    const row = await this.db.session.findUnique({ where: { id }, select: withCentreSelect });
    return row ? toWithCentre(row) : null;
  }

  async findViewById(id: string) {
    const row = await this.db.session.findUnique({ where: { id }, select: viewSelect });
    return row ? toView(row) : null;
  }

  async list(filter: SessionListFilter): Promise<SessionView[]> {
    const rows = await this.db.session.findMany({
      where: {
        sessionDate: { gte: isoToDate(filter.from), lte: isoToDate(filter.to) },
        ...(filter.status ? { status: filter.status } : {}),
        batch: {
          ...(filter.batchId ? { id: filter.batchId } : {}),
          ...(filter.centerId ? { centerId: filter.centerId } : {}),
          ...(filter.programId ? { programId: filter.programId } : {}),
        },
      },
      select: viewSelect,
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toView);
  }

  async futureRegularOpen(batchId: string, afterDate: string): Promise<SessionRecord[]> {
    const rows = await this.db.session.findMany({
      where: { batchId, origin: 'REGULAR', status: { in: ['SCHEDULED', 'HOLIDAY'] }, sessionDate: { gt: isoToDate(afterDate) } },
      select: recordSelect,
      orderBy: { sessionDate: 'asc' },
    });
    return rows.map(toSessionRecord);
  }

  async updateTimes(id: string, startAt: Date, endAt: Date): Promise<void> {
    await this.db.session.update({ where: { id }, data: { startAt, endAt } });
  }

  async deleteMany(ids: string[]): Promise<void> {
    if (ids.length > 0) await this.db.session.deleteMany({ where: { id: { in: ids } } });
  }

  async cancel(id: string, d: CancelDetails): Promise<SessionRecord> {
    const row = await this.db.session.update({
      where: { id },
      data: { status: 'CANCELLED', cancelReason: d.reason, cancelledAt: d.at, cancelledBy: d.by, compCreditGranted: d.compCreditGranted },
      select: recordSelect,
    });
    return toSessionRecord(row);
  }

  async cancelMany(ids: string[], d: CancelDetails): Promise<void> {
    if (ids.length === 0) return;
    await this.db.session.updateMany({
      where: { id: { in: ids } },
      data: { status: 'CANCELLED', cancelReason: d.reason, cancelledAt: d.at, cancelledBy: d.by, compCreditGranted: d.compCreditGranted },
    });
  }

  async markRescheduled(id: string, toSessionId: string): Promise<void> {
    await this.db.session.update({ where: { id }, data: { status: 'RESCHEDULED', rescheduledToSessionId: toSessionId } });
  }

  async scheduledInRange(range: { from: string; to: string }, scope: { centerId?: string | null; batchId?: string | null }): Promise<SessionWithCentre[]> {
    const rows = await this.db.session.findMany({
      where: {
        status: 'SCHEDULED',
        sessionDate: { gte: isoToDate(range.from), lte: isoToDate(range.to) },
        batch: { status: { not: 'CLOSED' }, ...(scope.centerId ? { centerId: scope.centerId } : {}), ...(scope.batchId ? { id: scope.batchId } : {}) },
      },
      select: withCentreSelect,
      orderBy: { startAt: 'asc' },
    });
    return rows.map(toWithCentre);
  }

  async withHoliday(holidayId: string, fromDate: string): Promise<SessionWithCentre[]> {
    const rows = await this.db.session.findMany({
      where: { holidayId, status: 'HOLIDAY', sessionDate: { gte: isoToDate(fromDate) } },
      select: withCentreSelect,
      orderBy: { startAt: 'asc' },
    });
    return rows.map(toWithCentre);
  }

  async setHoliday(ids: string[], holidayId: string): Promise<void> {
    if (ids.length > 0) await this.db.session.updateMany({ where: { id: { in: ids } }, data: { status: 'HOLIDAY', holidayId } });
  }

  async clearHoliday(ids: string[]): Promise<void> {
    if (ids.length > 0) await this.db.session.updateMany({ where: { id: { in: ids } }, data: { status: 'SCHEDULED', holidayId: null } });
  }

  async tagHoliday(ids: string[], holidayId: string): Promise<void> {
    if (ids.length > 0) await this.db.session.updateMany({ where: { id: { in: ids } }, data: { holidayId } });
  }

  async movedByHoliday(holidayId: string): Promise<SessionWithCentre[]> {
    const rows = await this.db.session.findMany({ where: { holidayId, status: 'RESCHEDULED' }, select: withCentreSelect, orderBy: { startAt: 'asc' } });
    return rows.map(toWithCentre);
  }

  async restoreMoved(id: string): Promise<void> {
    await this.db.session.update({ where: { id }, data: { status: 'SCHEDULED', rescheduledToSessionId: null, holidayId: null } });
  }

  async overlapsInBatch(batchId: string, startAt: Date, endAt: Date, excludeId?: string): Promise<boolean> {
    const count = await this.db.session.count({
      where: { batchId, status: 'SCHEDULED', startAt: { lt: endAt }, endAt: { gt: startAt }, ...(excludeId ? { id: { not: excludeId } } : {}) },
    });
    return count > 0;
  }
}
