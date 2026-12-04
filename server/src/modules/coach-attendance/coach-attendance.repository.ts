import type { DbClient } from '../../lib/prisma.js';
import { isoToDate } from '../../lib/time-ist.js';

export type CheckInStatus = 'PRESENT' | 'LATE';

export interface CheckInRecord {
  sessionId: string;
  coachId: string;
  checkInAt: Date;
  checkOutAt: Date | null;
  status: CheckInStatus;
}

/** Persistence of coach check-ins. Services depend on this interface, not on Prisma. */
export interface CoachAttendanceRepository {
  find(sessionId: string, coachId: string): Promise<CheckInRecord | null>;
  create(input: { sessionId: string; coachId: string; at: Date; status: CheckInStatus; lat: number | null; lng: number | null }): Promise<void>;
  /** Sets the check-out time once; false when the coach had already checked out. */
  checkOut(sessionId: string, coachId: string, at: Date): Promise<boolean>;
  /** Check-ins of sessions dated in [from, to], optionally of one coach. */
  inRange(from: string, to: string, coachId?: string): Promise<CheckInRecord[]>;
}

const toRecord = (r: { sessionId: string; coachId: string; checkInAt: Date; checkOutAt: Date | null; status: CheckInStatus }): CheckInRecord => ({
  sessionId: r.sessionId, coachId: r.coachId, checkInAt: r.checkInAt, checkOutAt: r.checkOutAt, status: r.status,
});

export class PrismaCoachAttendanceRepository implements CoachAttendanceRepository {
  constructor(private readonly db: DbClient) {}

  async find(sessionId: string, coachId: string): Promise<CheckInRecord | null> {
    const r = await this.db.coachAttendance.findUnique({ where: { sessionId_coachId: { sessionId, coachId } } });
    return r ? toRecord(r) : null;
  }

  async create(i: { sessionId: string; coachId: string; at: Date; status: CheckInStatus; lat: number | null; lng: number | null }): Promise<void> {
    await this.db.coachAttendance.create({ data: { sessionId: i.sessionId, coachId: i.coachId, checkInAt: i.at, status: i.status, checkInLat: i.lat, checkInLng: i.lng } });
  }

  async checkOut(sessionId: string, coachId: string, at: Date): Promise<boolean> {
    const res = await this.db.coachAttendance.updateMany({ where: { sessionId, coachId, checkOutAt: null }, data: { checkOutAt: at } });
    return res.count === 1;
  }

  async inRange(from: string, to: string, coachId?: string): Promise<CheckInRecord[]> {
    const rows = await this.db.coachAttendance.findMany({
      where: { ...(coachId ? { coachId } : {}), session: { sessionDate: { gte: isoToDate(from), lte: isoToDate(to) } } },
    });
    return rows.map(toRecord);
  }
}
