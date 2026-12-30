import type { DbClient } from '../../lib/prisma.js';
import { isoToDate } from '../../lib/time-ist.js';

export type CheckInStatus = 'PRESENT' | 'LATE';

export interface CheckInRecord {
  sessionId: string;
  coachId: string;
  checkInAt: Date;
  checkOutAt: Date | null;
  status: CheckInStatus;
  hasCheckInPhoto: boolean;
  hasCheckOutPhoto: boolean;
  checkInPhotoNote: string | null;
  checkOutPhotoNote: string | null;
  checkInLat: number | null;
  checkInLng: number | null;
  checkOutLat: number | null;
  checkOutLng: number | null;
  checkInPlace: string | null;
  checkOutPlace: string | null;
}

export type PhotoKind = 'check-in' | 'check-out';
export interface PhotoProof {
  /** Key in the file store. */
  key?: string | undefined;
  /** Why there is no photo (camera unavailable). */
  note?: string | undefined;
}

/** Persistence of coach check-ins. Services depend on this interface, not on Prisma. */
export interface CoachAttendanceRepository {
  find(sessionId: string, coachId: string): Promise<CheckInRecord | null>;
  create(input: { sessionId: string; coachId: string; at: Date; status: CheckInStatus; lat: number | null; lng: number | null; place: string | null; proof: PhotoProof }): Promise<void>;
  /** Sets the check-out time once; false when the coach had already checked out. */
  checkOut(sessionId: string, coachId: string, at: Date, proof: PhotoProof, geo: { lat: number | null; lng: number | null; place: string | null }): Promise<boolean>;
  /** The stored photo key of a check-in or check-out, or null. */
  photoKey(sessionId: string, coachId: string, kind: PhotoKind): Promise<string | null>;
  /** Check-ins of sessions dated in [from, to], optionally of one coach. */
  inRange(from: string, to: string, coachId?: string): Promise<CheckInRecord[]>;
}

const coordinate = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

const toRecord = (r: { sessionId: string; coachId: string; checkInAt: Date; checkOutAt: Date | null; status: CheckInStatus; checkInPhotoKey: string | null; checkOutPhotoKey: string | null; checkInPhotoNote: string | null; checkOutPhotoNote: string | null; checkInLat: unknown; checkInLng: unknown; checkOutLat: unknown; checkOutLng: unknown; checkInPlace: string | null; checkOutPlace: string | null }): CheckInRecord => ({
  sessionId: r.sessionId, coachId: r.coachId, checkInAt: r.checkInAt, checkOutAt: r.checkOutAt, status: r.status,
  hasCheckInPhoto: r.checkInPhotoKey !== null, hasCheckOutPhoto: r.checkOutPhotoKey !== null, checkInPhotoNote: r.checkInPhotoNote, checkOutPhotoNote: r.checkOutPhotoNote,
  checkInLat: coordinate(r.checkInLat), checkInLng: coordinate(r.checkInLng), checkOutLat: coordinate(r.checkOutLat), checkOutLng: coordinate(r.checkOutLng),
  checkInPlace: r.checkInPlace, checkOutPlace: r.checkOutPlace,
});

export class PrismaCoachAttendanceRepository implements CoachAttendanceRepository {
  constructor(private readonly db: DbClient) {}

  async find(sessionId: string, coachId: string): Promise<CheckInRecord | null> {
    const r = await this.db.coachAttendance.findUnique({ where: { sessionId_coachId: { sessionId, coachId } } });
    return r ? toRecord(r) : null;
  }

  async create(i: { sessionId: string; coachId: string; at: Date; status: CheckInStatus; lat: number | null; lng: number | null; place: string | null; proof: PhotoProof }): Promise<void> {
    await this.db.coachAttendance.create({
      data: { sessionId: i.sessionId, coachId: i.coachId, checkInAt: i.at, status: i.status, checkInLat: i.lat, checkInLng: i.lng, checkInPlace: i.place, checkInPhotoKey: i.proof.key ?? null, checkInPhotoNote: i.proof.note ?? null },
    });
  }

  async checkOut(sessionId: string, coachId: string, at: Date, proof: PhotoProof, geo: { lat: number | null; lng: number | null; place: string | null }): Promise<boolean> {
    const res = await this.db.coachAttendance.updateMany({ where: { sessionId, coachId, checkOutAt: null }, data: { checkOutAt: at, checkOutLat: geo.lat, checkOutLng: geo.lng, checkOutPlace: geo.place, checkOutPhotoKey: proof.key ?? null, checkOutPhotoNote: proof.note ?? null } });
    return res.count === 1;
  }

  async photoKey(sessionId: string, coachId: string, kind: PhotoKind): Promise<string | null> {
    const r = await this.db.coachAttendance.findUnique({ where: { sessionId_coachId: { sessionId, coachId } }, select: { checkInPhotoKey: true, checkOutPhotoKey: true } });
    return (kind === 'check-in' ? r?.checkInPhotoKey : r?.checkOutPhotoKey) ?? null;
  }

  async inRange(from: string, to: string, coachId?: string): Promise<CheckInRecord[]> {
    const rows = await this.db.coachAttendance.findMany({
      where: { ...(coachId ? { coachId } : {}), session: { sessionDate: { gte: isoToDate(from), lte: isoToDate(to) } } },
    });
    return rows.map(toRecord);
  }
}
