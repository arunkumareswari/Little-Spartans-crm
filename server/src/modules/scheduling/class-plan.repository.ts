import { dateToIso, isoToDate } from '../../lib/time-ist.js';
import type { DbClient } from '../../lib/prisma.js';

export interface SessionDetails {
  title?: string | null | undefined;
  venue?: string | null | undefined;
  notes?: string | null | undefined;
  highlights?: string | null | undefined;
}

export interface ClassPlanRepository {
  detailsInRange(from: string, to: string): Promise<Array<{ sessionId: string; title: string | null; venue: string | null; notes: string | null; highlights: string | null }>>;
  saveDetails(sessionId: string, details: SessionDetails): Promise<void>;
  dayNotesInRange(from: string, to: string): Promise<Array<{ date: string; note: string }>>;
  /** An empty note removes the day's note. */
  saveDayNote(date: string, note: string, by: string): Promise<void>;
  isHoliday(date: string, centerId: string, batchId: string): Promise<boolean>;
  /** Classes of a day that still stand (scheduled or completed). */
  classesOn(date: string): Promise<Array<{ id: string; batchId: string; startTime: Date; endTime: Date; title: string | null; venue: string | null; notes: string | null }>>;
  markCompleted(sessionId: string): Promise<void>;
}

export class PrismaClassPlanRepository implements ClassPlanRepository {
  constructor(private readonly db: DbClient) {}

  async detailsInRange(from: string, to: string) {
    return this.db.sessionDetail.findMany({ where: { session: { sessionDate: { gte: isoToDate(from), lte: isoToDate(to) } } } });
  }

  async saveDetails(sessionId: string, details: SessionDetails): Promise<void> {
    const data = {
      ...(details.title !== undefined ? { title: details.title } : {}),
      ...(details.venue !== undefined ? { venue: details.venue } : {}),
      ...(details.notes !== undefined ? { notes: details.notes } : {}),
      ...(details.highlights !== undefined ? { highlights: details.highlights } : {}),
    };
    await this.db.sessionDetail.upsert({ where: { sessionId }, create: { sessionId, ...data }, update: data });
  }

  async dayNotesInRange(from: string, to: string) {
    const rows = await this.db.dayNote.findMany({ where: { date: { gte: isoToDate(from), lte: isoToDate(to) } } });
    return rows.map((r) => ({ date: dateToIso(r.date), note: r.note }));
  }

  async saveDayNote(date: string, note: string, by: string): Promise<void> {
    if (!note) {
      await this.db.dayNote.deleteMany({ where: { date: isoToDate(date) } });
      return;
    }
    await this.db.dayNote.upsert({ where: { date: isoToDate(date) }, create: { date: isoToDate(date), note, updatedBy: by }, update: { note, updatedBy: by, updatedAt: new Date() } });
  }

  async isHoliday(date: string, centerId: string, batchId: string): Promise<boolean> {
    const day = isoToDate(date);
    const count = await this.db.holiday.count({
      where: { deletedAt: null, dateFrom: { lte: day }, dateTo: { gte: day }, OR: [{ scope: 'GLOBAL' }, { scope: 'CENTER', centerId }, { scope: 'BATCH', batchId }] },
    });
    return count > 0;
  }

  async classesOn(date: string) {
    const rows = await this.db.session.findMany({
      where: { sessionDate: isoToDate(date), status: { in: ['SCHEDULED', 'COMPLETED'] } },
      select: { id: true, batchId: true, startAt: true, endAt: true, detail: true },
      orderBy: { startAt: 'asc' },
    });
    return rows.map((r) => ({ id: r.id, batchId: r.batchId, startTime: r.startAt, endTime: r.endAt, title: r.detail?.title ?? null, venue: r.detail?.venue ?? null, notes: r.detail?.notes ?? null }));
  }

  async markCompleted(sessionId: string): Promise<void> {
    await this.db.session.update({ where: { id: sessionId }, data: { status: 'COMPLETED' } });
  }
}
