import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, CodedConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../core/errors.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import type { FileStore } from '../../integrations/file-store.js';
import type { PlaceLookup } from '../../integrations/place-lookup.js';
import { parseImageDataUrl } from '../../lib/image-upload.js';
import { isoToDate } from '../../lib/time-ist.js';
import { auditFrom } from '../audit/audit.repository.js';
import type { CheckInStatus, PhotoKind, PhotoProof } from './coach-attendance.repository.js';

export type CoachAttendanceRepos = Pick<Repositories, 'coachAttendance' | 'classSessions' | 'assignments' | 'coaches' | 'audit' | 'events'>;

/** A coach may check in this long before the session starts, and is late after the grace period. */
export const EARLY_MINUTES = 60;
export const GRACE_MINUTES = 10;
const MAX_RANGE_DAYS = 62;
const MINUTE = 60_000;

export type DayStatus = CheckInStatus | 'MISSED' | 'UPCOMING';

export interface CoachDayRow {
  session: { id: string; sessionDate: string; startAt: Date; endAt: Date; batch: { id: string; name: string }; center: { id: string; name: string } };
  coach: { id: string; code: string; name: string };
  role: string;
  status: DayStatus;
  checkInAt: Date | null;
  checkOutAt: Date | null;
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

/** What the coach sends with a check-in or check-out: a photo (data URL), or why there is none. */
export interface PhotoInput {
  photo?: string | undefined;
  exceptionReason?: string | undefined;
}

/**
 * Coach attendance (SESS-03, SESS-10).
 *  CA-01 A coach checks in only to a session they are assigned to that can still happen (scheduled or completed).
 *  CA-02 Check-in opens 60 minutes before the session starts and closes when it ends.
 *  CA-03 One check-in per coach per session (409 ALREADY_CHECKED_IN).
 *  CA-04 More than 10 minutes after the start is LATE, otherwise PRESENT.
 *  CA-05 Check-out needs a check-in, happens once, and is not before the check-in.
 *  CA-06 A photo may come with a check-in and a check-out: JPEG or PNG, up to 2 MB, kept in the file store. Without one, the reason can be kept instead.
 *  CA-07 A photo is seen by the coach it belongs to, the Super Coach and the Admin only.
 *  A session that ended without a check-in is MISSED in the register; an upcoming or running one is UPCOMING.
 */
export class CoachAttendanceService {
  constructor(private readonly deps: { uow: UnitOfWork<CoachAttendanceRepos>; clock: Clock; files: FileStore; places: PlaceLookup }) {}

  /** Looked up before the transaction opens, so a slow answer never holds the database. */
  private async placeOf(geo: { lat?: number | undefined; lng?: number | undefined }): Promise<string | null> {
    return geo.lat === undefined || geo.lng === undefined ? null : this.deps.places.find(geo.lat, geo.lng);
  }

  /** CA-06: validates the photo and stores it under `key`; the returned proof goes on the row. */
  private async keep(input: PhotoInput, key: (ext: string) => string): Promise<PhotoProof> {
    if (input.photo) {
      const image = parseImageDataUrl(input.photo);
      const stored = key(image.ext);
      await this.deps.files.save(stored, image.data);
      return { key: stored };
    }
    const note = input.exceptionReason?.trim();
    return note ? { note } : {};
  }

  private get repos(): CoachAttendanceRepos {
    return this.deps.uow.repos;
  }

  private async assigned(repos: CoachAttendanceRepos, actor: ActorContext, sessionId: string) {
    const coach = await repos.coaches.findByUserId(actor.userId);
    if (!coach) throw new ForbiddenError();
    const session = await repos.classSessions.findViewById(sessionId);
    if (!session) throw new NotFoundError('Session', sessionId);
    if (!(await repos.assignments.liveForSessions([sessionId])).some((a) => a.coachId === coach.id)) throw new ForbiddenError('You are not assigned to this session.');
    return { coach, session };
  }

  /** CA-01..CA-04. */
  async checkIn(actor: ActorContext, sessionId: string, geo: { lat?: number | undefined; lng?: number | undefined }, proof: PhotoInput = {}): Promise<{ status: CheckInStatus; checkInAt: Date }> {
    const place = await this.placeOf(geo);
    return this.deps.uow.run(async (repos) => {
      const { coach, session } = await this.assigned(repos, actor, sessionId);
      if (!['SCHEDULED', 'COMPLETED'].includes(session.status)) throw new BusinessRuleError('SESSION_NOT_ACTIVE', 'This session was cancelled, is a holiday or was moved.');
      const now = this.deps.clock.now();
      if (now.getTime() < session.startAt.getTime() - EARLY_MINUTES * MINUTE) throw new BusinessRuleError('CHECK_IN_NOT_OPEN', `Check-in opens ${EARLY_MINUTES} minutes before the session.`);
      if (now.getTime() > session.endAt.getTime()) throw new BusinessRuleError('CHECK_IN_CLOSED', 'This session is over.');
      if (await repos.coachAttendance.find(sessionId, coach.id)) throw new CodedConflictError('ALREADY_CHECKED_IN', 'You have already checked in to this session.');
      const status: CheckInStatus = now.getTime() > session.startAt.getTime() + GRACE_MINUTES * MINUTE ? 'LATE' : 'PRESENT';
      const kept = await this.keep(proof, (ext) => `coach-attendance/${sessionId}/${coach.id}/check-in.${ext}`);
      await repos.coachAttendance.create({ sessionId, coachId: coach.id, at: now, status, lat: geo.lat ?? null, lng: geo.lng ?? null, place, proof: kept });
      await repos.audit.append(auditFrom(actor, { action: 'coach_attendance.check_in', entityType: 'session', entityId: sessionId, after: { coachId: coach.id, status, hasLocation: geo.lat !== undefined, hasPhoto: Boolean(kept.key), photoNote: kept.note ?? null } }));
      await repos.events.append('COACH_CHECKED_IN', { sessionId, coachId: coach.id, status });
      return { status, checkInAt: now };
    });
  }

  /** CA-05. */
  async checkOut(actor: ActorContext, sessionId: string, geo: { lat?: number | undefined; lng?: number | undefined }, proof: PhotoInput = {}): Promise<{ checkOutAt: Date }> {
    const place = await this.placeOf(geo);
    return this.deps.uow.run(async (repos) => {
      const { coach } = await this.assigned(repos, actor, sessionId);
      const record = await repos.coachAttendance.find(sessionId, coach.id);
      if (!record) throw new BusinessRuleError('NOT_CHECKED_IN', 'Check in before checking out.');
      if (record.checkOutAt) throw new CodedConflictError('ALREADY_CHECKED_OUT', 'You have already checked out of this session.');
      const now = this.deps.clock.now();
      const kept = await this.keep(proof, (ext) => `coach-attendance/${sessionId}/${coach.id}/check-out.${ext}`);
      if (!(await repos.coachAttendance.checkOut(sessionId, coach.id, now, kept, { lat: geo.lat ?? null, lng: geo.lng ?? null, place }))) throw new CodedConflictError('ALREADY_CHECKED_OUT', 'You have already checked out of this session.');
      await repos.audit.append(auditFrom(actor, { action: 'coach_attendance.check_out', entityType: 'session', entityId: sessionId, after: { coachId: coach.id, hasLocation: geo.lat !== undefined, hasPhoto: Boolean(kept.key), photoNote: kept.note ?? null } }));
      return { checkOutAt: now };
    });
  }

  /** CA-07. A coach sees only their own photos; the Super Coach and Admin see anyone's. */
  async photo(actor: ActorContext, sessionId: string, coachId: string, kind: PhotoKind): Promise<{ data: Buffer; contentType: string }> {
    if (actor.role === 'COACH') {
      const own = await this.repos.coaches.findByUserId(actor.userId);
      if (!own || own.id !== coachId) throw new ForbiddenError();
    }
    const key = await this.repos.coachAttendance.photoKey(sessionId, coachId, kind);
    const data = key ? await this.deps.files.read(key) : null;
    if (!key || !data) throw new NotFoundError('Photo', `${sessionId}/${kind}`);
    return { data, contentType: key.endsWith('.png') ? 'image/png' : 'image/jpeg' };
  }

  /** The register: every assigned session in the range with its check-in state. A coach sees only their own. */
  async register(actor: ActorContext, query: { from: string; to: string; coachId?: string | undefined }): Promise<CoachDayRow[]> {
    const span = (isoToDate(query.to).getTime() - isoToDate(query.from).getTime()) / 86_400_000;
    if (span < 0 || span > MAX_RANGE_DAYS) throw new ValidationError(`Pick a range of at most ${MAX_RANGE_DAYS} days.`);
    let coachId = query.coachId;
    if (actor.role === 'COACH') {
      const own = await this.repos.coaches.findByUserId(actor.userId);
      if (!own) throw new ForbiddenError();
      coachId = own.id;
    }
    const [assignments, records] = await Promise.all([
      this.repos.assignments.list({ from: query.from, to: query.to, ...(coachId ? { coachId } : {}) }),
      this.repos.coachAttendance.inRange(query.from, query.to, coachId),
    ]);
    const byKey = new Map(records.map((r) => [`${r.sessionId}:${r.coachId}`, r]));
    const now = this.deps.clock.now().getTime();
    return assignments
      .filter((a) => ['SCHEDULED', 'COMPLETED'].includes(a.session.status))
      .map((a) => {
        const r = byKey.get(`${a.session.id}:${a.coach.id}`);
        const status: DayStatus = r ? r.status : a.session.endAt.getTime() < now ? 'MISSED' : 'UPCOMING';
        return {
          session: { id: a.session.id, sessionDate: a.session.sessionDate, startAt: a.session.startAt, endAt: a.session.endAt, batch: a.session.batch, center: a.session.center },
          coach: a.coach, role: a.role, status, checkInAt: r?.checkInAt ?? null, checkOutAt: r?.checkOutAt ?? null,
          hasCheckInPhoto: r?.hasCheckInPhoto ?? false, hasCheckOutPhoto: r?.hasCheckOutPhoto ?? false, checkInPhotoNote: r?.checkInPhotoNote ?? null, checkOutPhotoNote: r?.checkOutPhotoNote ?? null,
          checkInLat: r?.checkInLat ?? null, checkInLng: r?.checkInLng ?? null, checkOutLat: r?.checkOutLat ?? null, checkOutLng: r?.checkOutLng ?? null,
          checkInPlace: r?.checkInPlace ?? null, checkOutPlace: r?.checkOutPlace ?? null,
        };
      });
  }
}

