import { z } from 'zod';

/** Shared request/response shapes for batches, sessions and holidays (plan §6). */

const isRealDate = (value: string) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

/** "YYYY-MM-DD" that exists on the calendar (rejects 2026-02-30 and 2026-13-01 with a 400). */
export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
  .refine(isRealDate, 'Enter a date that exists on the calendar');
export const clockTime = z.string().regex(/^\d{2}:\d{2}$/, 'Use the format HH:mm');
export const uuid = z.string().uuid();
export const idParams = z.object({ id: uuid });

export const BATCH_STATUSES = ['ACTIVE', 'PAUSED', 'CLOSED'] as const;
export const SESSION_STATUSES = ['SCHEDULED', 'COMPLETED', 'CANCELLED', 'RESCHEDULED', 'HOLIDAY'] as const;
export const HOLIDAY_SCOPES = ['GLOBAL', 'CENTER', 'BATCH'] as const;
export const HOLIDAY_REASONS = ['PUBLIC', 'RAIN', 'OTHER'] as const;

const nameRef = z.object({ id: uuid, name: z.string() });

export const batchSchema = z.object({
  id: uuid,
  programId: uuid,
  centerId: uuid,
  name: z.string(),
  daysOfWeek: z.array(z.number().int().min(1).max(7)),
  startTime: z.string(),
  endTime: z.string(),
  capacity: z.number().int(),
  validFrom: isoDate,
  validTo: isoDate.nullable(),
  status: z.enum(BATCH_STATUSES),
  generatedThrough: isoDate.nullable(),
  createdAt: z.date(),
  description: z.string().nullable(),
  ageLabel: z.string().nullable(),
  level: z.string().nullable(),
  defaultCoachId: uuid.nullable(),
  defaultCoach2Id: uuid.nullable(),
  kidsPerCoach: z.number().int().nullable(),
  sessionsPerTerm: z.number().int().nullable(),
  defaultCoach: nameRef.nullable(),
  defaultCoach2: nameRef.nullable(),
  center: nameRef,
  program: nameRef.extend({ minAgeMonths: z.number().int(), maxAgeMonths: z.number().int() }),
  upcomingSessions: z.number().int(),
  enrolled: z.number().int(),
  waitlisted: z.number().int(),
});

export const waitlistSchema = z.object({
  items: z.array(z.object({ kidId: uuid, code: z.string(), name: z.string(), dob: isoDate, addedAt: z.date() })),
});

export const batchRosterSchema = z.object({
  items: z.array(z.object({
    enrolmentId: uuid, kidId: uuid, code: z.string(), name: z.string(), dob: isoDate, startDate: isoDate, endDate: isoDate, phase: z.enum(['UPCOMING', 'RUNNING']), version: z.number().int(), parentName: z.string().nullable(),
  })),
});

export const sessionSchema = z.object({
  id: uuid,
  batchId: uuid,
  origin: z.enum(['REGULAR', 'RESCHEDULE', 'EXTRA']),
  occurrenceDate: isoDate.nullable(),
  sessionDate: isoDate,
  startAt: z.date(),
  endAt: z.date(),
  status: z.enum(SESSION_STATUSES),
  holidayId: uuid.nullable(),
  rescheduledToSessionId: uuid.nullable(),
  cancelReason: z.string().nullable(),
  compCreditGranted: z.boolean(),
  cancelledAt: z.date().nullable(),
  batch: nameRef,
  center: nameRef,
  program: nameRef,
  holiday: z.object({ id: uuid, reason: z.enum(HOLIDAY_REASONS), note: z.string().nullable() }).nullable(),
});

const sessionLink = z.object({ id: uuid, sessionDate: isoDate, startAt: z.date(), endAt: z.date(), status: z.enum(SESSION_STATUSES) });

export const sessionDetailSchema = sessionSchema.extend({
  rescheduledTo: sessionLink.nullable(),
  rescheduledFrom: sessionLink.nullable(),
});

export const holidaySchema = z.object({
  id: uuid,
  scope: z.enum(HOLIDAY_SCOPES),
  centerId: uuid.nullable(),
  batchId: uuid.nullable(),
  dateFrom: isoDate,
  dateTo: isoDate,
  reason: z.enum(HOLIDAY_REASONS),
  note: z.string().nullable(),
  category: z.string().nullable().optional(),
  createdAt: z.date(),
  center: nameRef.nullable(),
  batch: nameRef.nullable(),
});
