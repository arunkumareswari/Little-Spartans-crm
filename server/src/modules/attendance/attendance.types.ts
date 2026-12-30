export const MARKS = ['PRESENT', 'ABSENT'] as const;
export type Mark = (typeof MARKS)[number];

export const APPROVALS = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type Approval = (typeof APPROVALS)[number];

/** A kid expected at a session: has a live enrolment covering the session date. */
export interface RosterKid {
  enrolmentId: string;
  childId: string;
  code: string;
  name: string;
  /** REGULAR: enrolled in the batch. COMPENSATION: booked into this session with a credit. */
  /** MOVED: a kid of another location attending this one class here. */
  kind: 'REGULAR' | 'COMPENSATION' | 'MOVED';
  /** End of the kid's enrolment (a missed class earns a credit that lasts until then). */
  endDate: string | null;
  /** A COMPENSATION kid's own location. */
  fromCenter?: string | undefined;
  /** The make-up booking, for COMPENSATION kids. */
  bookingId: string | null;
}

export interface AttendanceRecord {
  id: string;
  sessionId: string;
  childId: string;
  enrolmentId: string;
  status: Mark;
  markedBy: string;
  markedAt: Date;
  overrideReason: string | null;
  approvalStatus: Approval;
  version: number;
}

/** What a coach sees of a kid on the roster: limited fields (BA §3), plus the primary parent to reach on the day. */
export interface RosterProfile {
  dob: string;
  gender: 'MALE' | 'FEMALE' | 'OTHER' | null;
  specialNeeds: boolean;
  parentName: string | null;
  parentPhone: string | null;
}

export interface RosterRow extends RosterKid {
  profile: RosterProfile | null;
  /** UNMARKED until a coach or the Admin marks the kid. */
  status: Mark | 'UNMARKED';
  attendanceId: string | null;
  approvalStatus: Approval | null;
  markedAt: Date | null;
  overridden: boolean;
}

export interface SessionRoster {
  session: {
    id: string;
    sessionDate: string;
    startAt: Date;
    endAt: Date;
    status: string;
    batch: { id: string; name: string };
    center: { id: string; name: string };
    program: { id: string; name: string };
  };
  /** Whether the caller may mark right now (assigned coach inside the window, or Admin). */
  canMark: boolean;
  /** Why not, when canMark is false. */
  lockedReason: string | null;
  summary: { total: number; present: number; absent: number; unmarked: number };
  rows: RosterRow[];
}

export interface NewMark {
  sessionId: string;
  childId: string;
  enrolmentId: string;
  status: Mark;
  by: string;
  at: Date;
  overrideReason?: string | null;
  approvalStatus: Approval;
}

export interface AttendanceFilter {
  sessionId?: string | undefined;
  childId?: string | undefined;
  centerId?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  status?: Mark | undefined;
  /** Only sessions this coach is assigned to. */
  coachId?: string | undefined;
}

export interface AttendanceView {
  id: string;
  status: Mark;
  markedAt: Date;
  overridden: boolean;
  approvalStatus: Approval;
  reviewNote: string | null;
  /** Coaches assigned to the session. */
  coachName: string | null;
  /** Who made or last changed the mark. */
  markedByName: string | null;
  /** Age on the day of the request, in months; no date of birth leaves this module. */
  child: { id: string; code: string; name: string; ageMonths: number; gender: 'MALE' | 'FEMALE' | 'OTHER' | null };
  session: { id: string; sessionDate: string; startAt: Date; batch: { id: string; name: string }; center: { id: string; name: string }; program: { id: string; name: string } };
}

/** Raw material for the overview: sessions, who was expected, and what was marked. */
export interface SummaryData {
  sessions: Array<{ id: string; date: string; batchId: string; batchName: string; centerId: string; centerName: string }>;
  enrolments: Array<{ batchId: string; startDate: string; endDate: string }>;
  marks: Array<{ sessionId: string; status: Mark; count: number }>;
  /** Make-up bookings per session (kids expected besides the enrolled ones). */
  bookings: Array<{ sessionId: string; count: number }>;
}

export interface Tally {
  sessions: number;
  expected: number;
  present: number;
  absent: number;
  unmarked: number;
  /** Present out of the kids marked, in percent (null when nobody is marked). */
  ratePct: number | null;
}

export interface AttendanceSummary {
  from: string;
  to: string;
  totals: Tally;
  byCenter: Array<Tally & { centerId: string; centerName: string }>;
  byBatch: Array<Tally & { batchId: string; batchName: string; centerName: string }>;
  daily: Array<Tally & { date: string }>;
}
