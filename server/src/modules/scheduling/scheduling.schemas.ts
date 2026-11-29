import { z } from 'zod';

/** Shared request/response shapes for batches, sessions and holidays (plan §6). */

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD');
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
  center: nameRef,
  program: nameRef.extend({ minAgeMonths: z.number().int(), maxAgeMonths: z.number().int() }),
  upcomingSessions: z.number().int(),
});

export const sessionSchema = z.object({
  id: uuid,
  batchId: uuid,
  origin: z.enum(['REGULAR', 'RESCHEDULE']),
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
  createdAt: z.date(),
  center: nameRef.nullable(),
  batch: nameRef.nullable(),
});
