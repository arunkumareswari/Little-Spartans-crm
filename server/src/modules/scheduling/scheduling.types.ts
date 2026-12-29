import type { BatchStatus, HolidayReason, HolidayScope, SessionOrigin, SessionStatus } from '@prisma/client';

/**
 * Domain shapes for scheduling. Calendar dates are "YYYY-MM-DD" strings (IST),
 * instants are Date objects. Prisma types never leave the repositories.
 */
export type { BatchStatus, HolidayReason, HolidayScope, SessionOrigin, SessionStatus };

export interface BatchRecord {
  id: string;
  programId: string;
  centerId: string;
  name: string;
  daysOfWeek: number[];
  startTime: string;
  endTime: string;
  capacity: number;
  validFrom: string;
  validTo: string | null;
  status: BatchStatus;
  generatedThrough: string | null;
  closedAt: Date | null;
  createdAt: Date;
  description: string | null;
  ageLabel: string | null;
  level: string | null;
  /** Regular coaches: generated classes get them as COACH_1 / COACH_2. */
  defaultCoachId: string | null;
  defaultCoach2Id: string | null;
  /** The user who last set the regular coaches (the assigner of their automatic assignments). */
  coachesSetBy: string | null;
  /** Coach-to-kid ratio 1 : kidsPerCoach. */
  kidsPerCoach: number | null;
  /** Classes per term in this batch; null = the program's default. */
  sessionsPerTerm: number | null;
}

export interface BatchView extends BatchRecord {
  center: { id: string; name: string };
  defaultCoach: { id: string; name: string } | null;
  defaultCoach2: { id: string; name: string } | null;
  program: { id: string; name: string; minAgeMonths: number; maxAgeMonths: number };
  upcomingSessions: number;
  /** Kids holding a seat now or later: active enrolments that have not ended yet. */
  enrolled: number;
  /** Kids waiting for a seat. */
  waitlisted: number;
}

/** A kid waiting for a seat in a batch. */
export interface WaitlistItem {
  kidId: string;
  code: string;
  name: string;
  dob: string;
  addedAt: Date;
}

/** One kid on a batch's roster. */
export interface BatchRosterItem {
  enrolmentId: string;
  kidId: string;
  code: string;
  name: string;
  dob: string;
  startDate: string;
  endDate: string;
  parentName: string | null;
  phase: 'UPCOMING' | 'RUNNING';
  /** The enrolment's version, needed to withdraw it. */
  version: number;
}

export interface SessionRecord {
  id: string;
  batchId: string;
  origin: SessionOrigin;
  occurrenceDate: string | null;
  sessionDate: string;
  startAt: Date;
  endAt: Date;
  status: SessionStatus;
  holidayId: string | null;
  rescheduledToSessionId: string | null;
  cancelReason: string | null;
  compCreditGranted: boolean;
  cancelledAt: Date | null;
}

/** A session plus the centre of its batch (needed to match centre-scoped holidays). */
export interface SessionWithCentre extends SessionRecord {
  centerId: string;
}

export interface SessionView extends SessionRecord {
  batch: { id: string; name: string };
  center: { id: string; name: string };
  program: { id: string; name: string };
  holiday: { id: string; reason: HolidayReason; note: string | null } | null;
}

export interface NewSession {
  batchId: string;
  origin: SessionOrigin;
  occurrenceDate: string | null;
  sessionDate: string;
  startAt: Date;
  endAt: Date;
  status: SessionStatus;
  holidayId: string | null;
}

export interface HolidayRecord {
  id: string;
  scope: HolidayScope;
  centerId: string | null;
  batchId: string | null;
  dateFrom: string;
  dateTo: string;
  reason: HolidayReason;
  note: string | null;
  category?: string | null;
  createdAt: Date;
  center: { id: string; name: string } | null;
  batch: { id: string; name: string } | null;
}

export interface NewHoliday {
  scope: HolidayScope;
  centerId: string | null;
  batchId: string | null;
  dateFrom: string;
  dateTo: string;
  reason: HolidayReason;
  note: string | null;
  category?: string | null;
}

export type DomainEventType =
  | 'SESSION_ADDED'
  | 'SESSION_CANCELLED'
  | 'COACH_ASSIGNED'
  | 'COACH_ASSIGNMENT_CHANGED'
  | 'COACH_UNASSIGNED'
  | 'SESSION_RESCHEDULED'
  | 'HOLIDAY_DECLARED'
  | 'HOLIDAY_REMOVED'
  | 'BATCH_SCHEDULE_CHANGED'
  | 'ENROLMENT_ACTIVATED'
  | 'ENROLMENT_RENEWED'
  | 'ENROLMENT_WITHDRAWN'
  | 'LEAD_CAPTURED'
  | 'LEAD_LOST'
  | 'LEAD_CONVERTED'
  | 'DEMO_BOOKED'
  | 'DEMO_RESCHEDULED'
  | 'DEMO_ATTENDED'
  | 'DEMO_NO_SHOW'
  | 'DEMO_CANCELLED'
  | 'COACH_CREATED'
  | 'COACH_DEACTIVATED'
  | 'COACH_REACTIVATED'
  | 'EQUIPMENT_REQUESTED'
  | 'EQUIPMENT_REVIEWED'
  | 'EQUIPMENT_FULFILLED'
  | 'ATTENDANCE_MARKED'
  | 'LEAVE_REQUESTED'
  | 'LEAVE_DECISION'
  | 'LEAVE_CONFLICT'
  | 'LEAVE_CANCELLED'
  | 'COACH_CHECKED_IN'
  | 'COMP_CONFIRMED'
  | 'COMP_CANCELLED'
  | 'PAYMENT_RECORDED';
