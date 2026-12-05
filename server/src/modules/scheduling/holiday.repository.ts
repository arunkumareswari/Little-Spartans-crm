import type { Prisma } from '@prisma/client';
import { dateToIso, isoToDate } from '../../lib/time-ist.js';
import type { DbClient } from '../../lib/prisma.js';
import type { HolidayRecord, NewHoliday } from './scheduling.types.js';

export interface HolidayRepository {
  create(input: NewHoliday, createdBy: string): Promise<HolidayRecord>;
  findById(id: string): Promise<HolidayRecord | null>;
  /** Non-deleted holidays that overlap the date range, oldest first. */
  overlapping(range: { from: string; to: string }): Promise<HolidayRecord[]>;
  softDelete(id: string, at: Date): Promise<void>;
}

const select = {
  id: true, scope: true, centerId: true, batchId: true, dateFrom: true, dateTo: true, reason: true, note: true, category: true, createdAt: true,
  center: { select: { id: true, name: true } },
  batch: { select: { id: true, name: true } },
} as const satisfies Prisma.HolidaySelect;

function toRecord(row: Prisma.HolidayGetPayload<{ select: typeof select }>): HolidayRecord {
  return { ...row, dateFrom: dateToIso(row.dateFrom), dateTo: dateToIso(row.dateTo) };
}

export class PrismaHolidayRepository implements HolidayRepository {
  constructor(private readonly db: DbClient) {}

  async create(input: NewHoliday, createdBy: string): Promise<HolidayRecord> {
    const row = await this.db.holiday.create({
      data: { ...input, dateFrom: isoToDate(input.dateFrom), dateTo: isoToDate(input.dateTo), createdBy },
      select,
    });
    return toRecord(row);
  }

  async findById(id: string): Promise<HolidayRecord | null> {
    const row = await this.db.holiday.findFirst({ where: { id, deletedAt: null }, select });
    return row ? toRecord(row) : null;
  }

  async overlapping(range: { from: string; to: string }): Promise<HolidayRecord[]> {
    const rows = await this.db.holiday.findMany({
      where: { deletedAt: null, dateFrom: { lte: isoToDate(range.to) }, dateTo: { gte: isoToDate(range.from) } },
      select,
      orderBy: [{ dateFrom: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(toRecord);
  }

  async softDelete(id: string, at: Date): Promise<void> {
    await this.db.holiday.update({ where: { id }, data: { deletedAt: at } });
  }
}
