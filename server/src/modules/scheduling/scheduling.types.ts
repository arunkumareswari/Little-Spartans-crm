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
}

export interface BatchView extends BatchRecord {
  center: { id: string; name: string };
  program: { id: string; name: string; minAgeMonths: number; maxAgeMonths: number };
  upcomingSessions: number;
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
}

export type DomainEventType =
  | 'SESSION_CANCELLED'
  | 'SESSION_RESCHEDULED'
  | 'HOLIDAY_DECLARED'
  | 'HOLIDAY_REMOVED'
  | 'BATCH_SCHEDULE_CHANGED'
  | 'ENROLMENT_ACTIVATED'
  | 'ENROLMENT_RENEWED'
  | 'ENROLMENT_WITHDRAWN';
