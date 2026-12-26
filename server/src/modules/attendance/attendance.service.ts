import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, ForbiddenError, NotFoundError, ValidationError } from '../../core/errors.js';
import type { ConfirmedChange } from '../../core/pagination.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import { dateToIso, isoToDate, todayIst } from '../../lib/time-ist.js';
import { auditFrom } from '../audit/audit.repository.js';
import type { AttendanceFilter, AttendanceSummary, AttendanceView, Tally, Mark, RosterKid, RosterRow, SessionRoster } from './attendance.types.js';

export type AttendanceRepos = Pick<Repositories, 'attendance' | 'compensation' | 'classSessions' | 'assignments' | 'coaches' | 'audit' | 'events'>;

/** Sessions that can carry attendance: not cancelled, not a holiday, not moved elsewhere. */
const MARKABLE = new Set(['SCHEDULED', 'COMPLETED']);
const WINDOW_TEXT = 'Attendance can be marked from the day before to the day after the session.';

const shiftDays = (iso: string, days: number): string => dateToIso(new Date(isoToDate(iso).getTime() + days * 86_400_000));

type Access = { ok: true } | { ok: false; code: string; message: string; forbidden?: boolean };

/**
 * Student attendance (SESS-01, SESS-04, BR-14).
 *  AT-01 The roster is the kids with an active enrolment covering the session date; marks are stored once taken.
 *  AT-02 A coach marks only sessions they are assigned to, from the day before to the day after the session (IST).
 *  AT-03 Cancelled, holiday and rescheduled sessions cannot be marked.
 *  AT-04 Only kids on the roster can be marked; one mark per kid per session, re-marking updates it.
 *  AT-05 The Admin can mark any session at any time; changing an existing mark needs a reason, and is audited as an override.
 *  AT-06 A coach's mark waits for the Admin's approval; the Admin's own marks are approved. A coach cannot change an approved mark.
 *  AT-07 The Admin approves or rejects; rejecting needs a reason, and an approved mark cannot be rejected. Make-up credits follow approval.
 */
export class AttendanceService {
  constructor(private readonly deps: { uow: UnitOfWork<AttendanceRepos>; clock: Clock }) {}

  private get repos(): AttendanceRepos {
    return this.deps.uow.repos;
  }

  private async coachIdOf(repos: AttendanceRepos, actor: ActorContext): Promise<string | null> {
    if (actor.role !== 'COACH') return null;
    const coach = await repos.coaches.findByUserId(actor.userId);
    if (!coach) throw new ForbiddenError();
    return coach.id;
  }

  /** Whether the actor may mark this session right now, and if not, why. */
  private async access(actor: ActorContext, repos: AttendanceRepos, sessionId: string, date: string, status: string): Promise<Access> {
    if (!MARKABLE.has(status)) return { ok: false, code: 'SESSION_NOT_MARKABLE', message: 'This session was cancelled, is a holiday or was moved, so attendance cannot be taken.' };
    if (actor.role === 'ADMIN') return { ok: true };
    if (actor.role !== 'COACH') return { ok: false, code: 'FORBIDDEN', message: 'Only the assigned coach or the Admin can mark attendance.', forbidden: true };
    const coachId = await this.coachIdOf(repos, actor);
    const assigned = (await repos.assignments.liveForSessions([sessionId])).some((a) => a.coachId === coachId);
    if (!assigned) return { ok: false, code: 'FORBIDDEN', message: 'You are not assigned to this session.', forbidden: true };
    const today = todayIst(this.deps.clock.now());
    if (today < shiftDays(date, -1) || today > shiftDays(date, 1)) return { ok: false, code: 'OUTSIDE_MARKING_WINDOW', message: WINDOW_TEXT };
    return { ok: true };
  }

  /** The roster of a session with each kid's mark. A coach sees only sessions they are assigned to. */
  async roster(actor: ActorContext, sessionId: string): Promise<SessionRoster> {
    const { classSessions: sessions, attendance, assignments } = this.repos;
    const session = await sessions.findViewById(sessionId);
    if (!session) throw new NotFoundError('Session', sessionId);
    if (actor.role === 'COACH') {
      const coachId = await this.coachIdOf(this.repos, actor);
      if (!(await assignments.liveForSessions([sessionId])).some((a) => a.coachId === coachId)) throw new ForbiddenError('You are not assigned to this session.');
    }
    const [expected, marks] = await Promise.all([this.expectedKids(this.repos, session.batch.id, session.sessionDate, sessionId), attendance.forSession(sessionId)]);
    const byChild = new Map(marks.map((m) => [m.childId, m]));
    const profiles = await attendance.profilesOf([...new Set([...expected.map((k) => k.childId), ...marks.map((m) => m.childId)])]);
    const rows: RosterRow[] = expected.map((k) => {
      const m = byChild.get(k.childId);
      return { ...k, profile: profiles.get(k.childId) ?? null, status: m?.status ?? 'UNMARKED', attendanceId: m?.id ?? null, approvalStatus: m?.approvalStatus ?? null, markedAt: m?.markedAt ?? null, overridden: Boolean(m?.overrideReason) };
    });
    // A kid marked earlier but no longer on the roster (withdrew) stays visible.
    const gone = marks.filter((m) => !expected.some((k) => k.childId === m.childId));
    if (gone.length) {
      const kids = new Map((await attendance.kidsByIds(gone.map((m) => m.childId))).map((k) => [k.id, k]));
      for (const m of gone) {
        const k = kids.get(m.childId);
        if (k) rows.push({ profile: profiles.get(k.id) ?? null, enrolmentId: m.enrolmentId, childId: k.id, code: k.code, name: k.name, kind: 'REGULAR', endDate: null, bookingId: null, status: m.status, attendanceId: m.id, approvalStatus: m.approvalStatus, markedAt: m.markedAt, overridden: Boolean(m.overrideReason) });
      }
    }
    const access = await this.access(actor, this.repos, sessionId, session.sessionDate, session.status);
    const present = rows.filter((r) => r.status === 'PRESENT').length;
    const absent = rows.filter((r) => r.status === 'ABSENT').length;
    return {
      session: { id: session.id, sessionDate: session.sessionDate, startAt: session.startAt, endAt: session.endAt, status: session.status, batch: session.batch, center: session.center, program: session.program },
      canMark: access.ok,
      lockedReason: access.ok ? null : access.message,
      summary: { total: rows.length, present, absent, unmarked: rows.length - present - absent },
      rows,
    };
  }

  /** AT-02..AT-05: marks several kids of one session. The Admin changing an existing mark must give a reason. */
  markBatch(actor: ActorContext, sessionId: string, entries: Array<{ childId: string; status: Mark }>, reason?: string): Promise<{ saved: number }> {
    return this.deps.uow.run(async (repos) => {
      const session = await repos.classSessions.findViewById(sessionId);
      if (!session) throw new NotFoundError('Session', sessionId);
      const access = await this.access(actor, repos, sessionId, session.sessionDate, session.status);
      if (!access.ok) {
        if (access.forbidden) throw new ForbiddenError(access.message);
        throw new BusinessRuleError(access.code, access.message);
      }
      if (new Set(entries.map((e) => e.childId)).size !== entries.length) throw new BusinessRuleError('DUPLICATE_KID', 'A kid appears twice in this request.');

      const expected = new Map((await this.expectedKids(repos, session.batch.id, session.sessionDate, sessionId)).map((k) => [k.childId, k]));
      const existing = new Map((await repos.attendance.forSession(sessionId)).map((m) => [m.childId, m]));
      const now = this.deps.clock.now();
      const note = reason?.trim() || null;
      const changes: Array<{ childId: string; from: Mark | null; to: Mark }> = [];

      for (const e of entries) {
        const kid = expected.get(e.childId);
        const before = existing.get(e.childId);
        if (!kid && !before) throw new BusinessRuleError('NOT_ON_ROSTER', 'One of the kids is not enrolled for this session.', { childId: e.childId });
        const sameValue = before?.status === e.status;
        // The same value again changes nothing, unless it is sent back after a rejection or the Admin settles a waiting mark.
        if (sameValue && before!.approvalStatus !== 'REJECTED' && (actor.role !== 'ADMIN' || before!.approvalStatus === 'APPROVED')) continue;
        if (before?.approvalStatus === 'APPROVED' && actor.role !== 'ADMIN') {
          throw new BusinessRuleError('ALREADY_APPROVED', 'This mark is already approved. Ask the Admin to correct it.');
        }
        const approvalStatus = actor.role === 'ADMIN' ? ('APPROVED' as const) : ('PENDING' as const);
        const override = Boolean(before) && !sameValue && actor.role === 'ADMIN';
        if (override && !note) throw new BusinessRuleError('REASON_REQUIRED', 'Say why an existing attendance mark is being changed.');
        const saved = await repos.attendance.upsert({
          sessionId, childId: e.childId, enrolmentId: (kid ?? before)!.enrolmentId, status: e.status, by: actor.userId, at: now,
          overrideReason: override ? note : null, approvalStatus,
        });
        if (approvalStatus === 'APPROVED') await this.syncCompensation(repos, { kid, saved });
        changes.push({ childId: e.childId, from: before?.status ?? null, to: e.status });
      }
      if (changes.length > 0) {
        const overridden = actor.role === 'ADMIN' && changes.some((c) => c.from && c.from !== c.to);
        await repos.audit.append(auditFrom(actor, {
          action: overridden ? 'attendance.override' : 'attendance.mark',
          entityType: 'session', entityId: sessionId, after: { changes }, ...(overridden ? { reason: note } : {}),
        }));
        await repos.events.append('ATTENDANCE_MARKED', { sessionId, batchId: session.batch.id, count: changes.length, by: actor.userId });
      }
      return { saved: changes.length };
    });
  }

  /** AT-07: the Admin's decision on marks waiting for approval. */
  review(actor: ActorContext, input: { attendanceIds: string[]; decision: 'APPROVE' | 'REJECT'; note?: string | undefined }): Promise<{ reviewed: number }> {
    const note = input.note?.trim() || null;
    if (input.decision === 'REJECT' && !note) throw new BusinessRuleError('REASON_REQUIRED', 'Say why the attendance is being returned.');
    const status = input.decision === 'APPROVE' ? ('APPROVED' as const) : ('REJECTED' as const);
    return this.deps.uow.run(async (repos) => {
      const marks = await repos.attendance.byIds(input.attendanceIds);
      if (marks.length !== new Set(input.attendanceIds).size) throw new NotFoundError('Attendance', input.attendanceIds.join(', '));
      const waiting = marks.filter((m) => m.approvalStatus !== status);
      if (status === 'REJECTED' && waiting.some((m) => m.approvalStatus === 'APPROVED')) {
        throw new BusinessRuleError('ALREADY_APPROVED', 'An approved mark cannot be rejected. Correct it instead.');
      }
      const now = this.deps.clock.now();
      const rosters = new Map<string, Map<string, RosterKid>>();
      for (const m of waiting) {
        await repos.attendance.setReview(m.id, { status, by: actor.userId, at: now, note });
        if (status !== 'APPROVED') continue;
        if (!rosters.has(m.sessionId)) {
          const session = (await repos.classSessions.findViewById(m.sessionId))!;
          rosters.set(m.sessionId, new Map((await this.expectedKids(repos, session.batch.id, session.sessionDate, m.sessionId)).map((k) => [k.childId, k])));
        }
        await this.syncCompensation(repos, { kid: rosters.get(m.sessionId)!.get(m.childId), saved: m });
      }
      if (waiting.length > 0) {
        await repos.audit.append(auditFrom(actor, {
          action: status === 'APPROVED' ? 'attendance.approve' : 'attendance.reject',
          entityType: 'attendance', entityId: waiting[0]!.id, after: { attendanceIds: waiting.map((m) => m.id) }, ...(note ? { reason: note } : {}),
        }));
      }
      return { reviewed: waiting.length };
    });
  }

  /** The kids expected at a session: the batch roster plus kids booked in with a compensation credit. */
  private async expectedKids(repos: AttendanceRepos, batchId: string, date: string, sessionId: string): Promise<RosterKid[]> {
    const regular = await repos.attendance.rosterOf(batchId, date);
    const comp = (await repos.compensation.forSession(sessionId)).map((b) => ({ enrolmentId: b.enrolmentId, childId: b.childId, code: b.code, name: b.name, kind: 'COMPENSATION' as const, endDate: null, bookingId: b.bookingId }));
    return [...regular, ...comp.filter((c) => !regular.some((r) => r.childId === c.childId))];
  }

  /**
   * CP-01 (BR-15): a regular ABSENT earns a credit; changing it back voids the credit, unless it is already spent.
   * A make-up session's mark moves its booking to ATTENDED or MISSED (no new credit).
   */
  private async syncCompensation(repos: AttendanceRepos, input: { kid: RosterKid | undefined; saved: { id: string; childId: string; enrolmentId: string; status: Mark } }): Promise<void> {
    const { kid, saved } = input;
    const { compensation } = repos;
    if (kid?.kind === 'COMPENSATION' && kid.bookingId) {
      await compensation.setBookingStatus(kid.bookingId, ['CONFIRMED', 'ATTENDED', 'MISSED'], saved.status === 'PRESENT' ? 'ATTENDED' : 'MISSED');
      return;
    }
    const credit = await compensation.creditOfAttendance(saved.id);
    if (saved.status === 'ABSENT') {
      if (!credit) {
        const endDate = kid?.endDate ?? (await compensation.enrolmentEnd(saved.enrolmentId));
        if (endDate && (await compensation.planAllows(saved.enrolmentId))) await compensation.createCredit({ childId: saved.childId, enrolmentId: saved.enrolmentId, attendanceId: saved.id, expiresOn: endDate });
      } else if (credit.status === 'VOID') {
        await compensation.setCreditStatus(credit.id, ['VOID'], 'AVAILABLE');
      }
      return;
    }
    if (credit && credit.status !== 'VOID') {
      if (credit.status === 'USED') throw new BusinessRuleError('CREDIT_IN_USE', 'This absence already earned a make-up class that is booked. Cancel that booking first.');
      await compensation.setCreditStatus(credit.id, ['AVAILABLE'], 'VOID');
    }
  }

  /**
   * The overview (SESS-10): per centre, per class and per day, counting sessions up to today. Expected = enrolled kids covering the date plus
   * make-up kids; unmarked = expected minus marked. The rate is present out of the kids marked.
   */
  async summary(query: { from: string; to: string; centerId?: string | undefined }): Promise<AttendanceSummary> {
    const span = (isoToDate(query.to).getTime() - isoToDate(query.from).getTime()) / 86_400_000;
    if (span < 0 || span > 92) throw new ValidationError('Pick a range of at most 92 days.');
    const today = todayIst(this.deps.clock.now());
    const data = await this.repos.attendance.summaryData({ ...query, to: query.to < today ? query.to : today });
    const mark = (id: string, status: Mark) => data.marks.find((m) => m.sessionId === id && m.status === status)?.count ?? 0;
    const empty = (): Tally => ({ sessions: 0, expected: 0, present: 0, absent: 0, unmarked: 0, ratePct: null });
    const add = (t: Tally, x: { expected: number; present: number; absent: number }) => {
      t.sessions += 1; t.expected += x.expected; t.present += x.present; t.absent += x.absent;
    };
    const finish = (t: Tally): Tally => ({ ...t, unmarked: Math.max(0, t.expected - t.present - t.absent), ratePct: t.present + t.absent > 0 ? Math.round((t.present / (t.present + t.absent)) * 1000) / 10 : null });
    const totals = empty();
    const centers = new Map<string, Tally & { centerId: string; centerName: string }>();
    const batches = new Map<string, Tally & { batchId: string; batchName: string; centerName: string }>();
    const days = new Map<string, Tally & { date: string }>();
    for (const s of data.sessions) {
      const regular = data.enrolments.filter((e) => e.batchId === s.batchId && e.startDate <= s.date && e.endDate >= s.date).length;
      const x = { expected: regular + (data.bookings.find((b) => b.sessionId === s.id)?.count ?? 0), present: mark(s.id, 'PRESENT'), absent: mark(s.id, 'ABSENT') };
      add(totals, x);
      if (!centers.has(s.centerId)) centers.set(s.centerId, { ...empty(), centerId: s.centerId, centerName: s.centerName });
      if (!batches.has(s.batchId)) batches.set(s.batchId, { ...empty(), batchId: s.batchId, batchName: s.batchName, centerName: s.centerName });
      if (!days.has(s.date)) days.set(s.date, { ...empty(), date: s.date });
      add(centers.get(s.centerId)!, x);
      add(batches.get(s.batchId)!, x);
      add(days.get(s.date)!, x);
    }
    const fin = <T extends Tally>(m: Map<string, T>): T[] => [...m.values()].map((t) => ({ ...t, ...finish(t) }));
    return {
      from: query.from, to: query.to, totals: finish(totals),
      byCenter: fin(centers).sort((a, b) => a.centerName.localeCompare(b.centerName)),
      byBatch: fin(batches).sort((a, b) => a.centerName.localeCompare(b.centerName) || a.batchName.localeCompare(b.batchName)),
      daily: fin(days).sort((a, b) => a.date.localeCompare(b.date)),
    };
  }

  /** Marks for reports and a kid's history. A coach sees only sessions they are assigned to. */
  async list(actor: ActorContext, filter: AttendanceFilter): Promise<AttendanceView[]> {
    const coachId = await this.coachIdOf(this.repos, actor);
    return this.repos.attendance.list({ ...filter, ...(coachId ? { coachId } : {}) }, todayIst(this.deps.clock.now()));
  }
}
