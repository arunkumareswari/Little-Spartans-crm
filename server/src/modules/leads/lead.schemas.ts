import { z } from 'zod';

export const phoneInput = z.string().trim().min(10, 'Enter a valid mobile number').max(20);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const ageMonths = z.number().int().min(0).max(216);
const gender = z.enum(['FEMALE', 'MALE', 'OTHER']);

const STAGES = ['NEW', 'CONTACTED', 'DEMO_REQUESTED', 'DEMO_ATTENDED', 'DEMO_NO_SHOW', 'CONVERTED', 'LOST', 'CLOSED'] as const;
const SOURCES = ['WEBSITE', 'WHATSAPP', 'INSTAGRAM', 'PHONE', 'WALK_IN', 'REFERRAL'] as const;
const DEMO_STATUSES = ['BOOKED', 'ATTENDED', 'NO_SHOW', 'CANCELLED', 'RESCHEDULED'] as const;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');

// ── Inputs ─────────────────────────────────────────────────────────

/** The public web form (LEAD-05). `website` is a honeypot: humans never see or fill it. */
export const webEnquiryInput = z.object({
  parentName: z.string().trim().min(2).max(120),
  phone: phoneInput,
  email: z.string().trim().email().max(254).nullable().optional(),
  childName: optionalText(80),
  childAgeMonths: ageMonths.nullable().optional(),
  childDob: isoDate.nullable().optional(),
  childGender: gender.nullable().optional(),
  programId: z.string().uuid().nullable().optional(),
  centerId: z.string().uuid().nullable().optional(),
  message: optionalText(1000),
  sourceRef: optionalText(120),
  consent: z.literal(true, { errorMap: () => ({ message: 'Please tick the consent box to continue' }) }),
  /** Optional and separate from `consent` (which is about answering this enquiry). */
  whatsappConsent: z.boolean().default(false),
  whatsappMarketingConsent: z.boolean().default(false),
  /** The class picked for the free demo (needs centre, program, kid's name and date of birth). */
  demoDate: isoDate.optional(),
  demoTime: hhmm.optional(),
  website: z.string().max(200).optional(),
});

export const manualLeadInput = z.object({
  source: z.enum(['WHATSAPP', 'INSTAGRAM', 'PHONE', 'WALK_IN', 'REFERRAL']),
  parentName: z.string().trim().min(2).max(120),
  phone: phoneInput,
  email: z.string().trim().email().max(254).nullable().optional(),
  childName: optionalText(80),
  childAgeMonths: ageMonths.nullable().optional(),
  childDob: isoDate.nullable().optional(),
  childGender: gender.nullable().optional(),
  programId: z.string().uuid().nullable().optional(),
  centerId: z.string().uuid().nullable().optional(),
  message: optionalText(1000),
  sourceRef: optionalText(120),
  whatsappConsent: z.boolean().default(false),
  whatsappMarketingConsent: z.boolean().default(false),
});

export const leadEditInput = z
  .object({
    version: z.number().int().min(1),
    parentName: z.string().trim().min(2).max(120).optional(),
    email: z.string().trim().email().max(254).nullable().optional(),
    childName: optionalText(80),
    childAgeMonths: ageMonths.nullable().optional(),
    childDob: isoDate.nullable().optional(),
    childGender: gender.nullable().optional(),
    programInterestId: z.string().uuid().nullable().optional(),
    preferredCenterId: z.string().uuid().nullable().optional(),
    notes: optionalText(2000),
    whatsappConsent: z.boolean().optional(),
    whatsappMarketingConsent: z.boolean().optional(),
  })
  .refine((b) => Object.keys(b).some((k) => k !== 'version'), 'Nothing to update');

export const stageInput = z.object({
  stage: z.enum(['CONTACTED', 'CLOSED', 'LOST']),
  reason: z.string().trim().min(3).max(500).optional(),
});

export const activityInput = z.object({
  type: z.enum(['CALL', 'NOTE', 'WHATSAPP_OUT', 'WHATSAPP_IN']),
  body: optionalText(1000),
  countsAsResponse: z.boolean().default(false),
});

export const leadListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  stage: z.enum(STAGES).optional(),
  source: z.enum(SOURCES).optional(),
  status: z.enum(['active', 'stale']).optional(),
  priority: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  centerId: z.string().uuid().optional(),
  programId: z.string().uuid().optional(),
  q: z.string().trim().max(100).optional(),
});

export const bookDemoInput = z.object({
  leadId: z.string().uuid(),
  centerId: z.string().uuid(),
  programId: z.string().uuid(),
  demoDate: isoDate,
  startTime: hhmm,
  childName: z.string().trim().min(1).max(80).optional(),
  childAgeMonths: ageMonths.optional(),
});

/** The slot for a reschedule or a re-demo. */
export const demoSlotInput = bookDemoInput.omit({ leadId: true });

export const cancelDemoInput = z.object({
  confirm: z.literal(true, { errorMap: () => ({ message: 'Confirmation is required' }) }),
  reason: z.string().trim().min(3, 'Please give a reason').max(500),
  loseLead: z.boolean().default(false),
});

export const assignCoachInput = z.object({ coachId: z.string().uuid().nullable() });

export const coachOptionSchema = z.object({ id: z.string().uuid(), fullName: z.string() });

export const markDemoInput = z.object({
  outcome: z.enum(['ATTENDED', 'NO_SHOW']),
  confirm: z.boolean().optional(),
  reason: z.string().trim().min(3).max(500).optional(),
});

export const demoOpeningsQuery = z.object({
  centerId: z.string().uuid(),
  programId: z.string().uuid(),
  /** How far ahead to look, in days. */
  days: z.coerce.number().int().min(1).max(120).default(60),
});

export const demoOpeningSchema = z.object({
  date: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  batchId: z.string().uuid(),
  batchName: z.string(),
  seatsLeft: z.number().int(),
});

/** What the public form may know of a class: no batch, no seats. */
export const publicClassTimeSchema = z.object({ date: z.string(), startTime: z.string(), endTime: z.string() });

export const demoListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  centerId: z.string().uuid().optional(),
  programId: z.string().uuid().optional(),
  leadId: z.string().uuid().optional(),
  status: z.enum(DEMO_STATUSES).optional(),
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
});

export const idParams = z.object({ id: z.string().uuid() });

// ── Outputs ────────────────────────────────────────────────────────

export const leadSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  source: z.enum(SOURCES),
  sourceRef: z.string().nullable(),
  parentName: z.string(),
  phoneE164: z.string(),
  email: z.string().nullable(),
  childName: z.string().nullable(),
  childAgeMonths: z.number().nullable(),
  childDob: z.string().nullable(),
  childGender: gender.nullable(),
  programInterestId: z.string().nullable(),
  programName: z.string().nullable(),
  preferredCenterId: z.string().nullable(),
  centerName: z.string().nullable(),
  stage: z.enum(STAGES),
  priorityFlag: z.boolean(),
  lastResponseAt: z.date(),
  lostReason: z.string().nullable(),
  closedReason: z.string().nullable(),
  consentAt: z.date().nullable(),
  whatsappConsentAt: z.date().nullable(),
  whatsappMarketingConsentAt: z.date().nullable(),
  notes: z.string().nullable(),
  version: z.number(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const leadViewSchema = leadSchema.extend({ isStale: z.boolean(), daysSinceResponse: z.number() });

export const activitySchema = z.object({
  id: z.string().uuid(),
  leadId: z.string().uuid(),
  type: z.enum(['CALL', 'NOTE', 'WHATSAPP_OUT', 'WHATSAPP_IN', 'STAGE_CHANGE', 'SYSTEM']),
  body: z.string().nullable(),
  countsAsResponse: z.boolean(),
  actorUserId: z.string().nullable(),
  occurredAt: z.date(),
});

export const demoSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  leadId: z.string().uuid(),
  parentName: z.string(),
  phoneE164: z.string(),
  coachId: z.string().uuid().nullable(),
  coachName: z.string().nullable(),
  classCoaches: z.array(z.object({ id: z.string().uuid(), fullName: z.string() })),
  rescheduleCount: z.number(),
  centerId: z.string().uuid(),
  centerName: z.string(),
  programId: z.string().uuid(),
  programName: z.string(),
  sessionId: z.string().nullable(),
  demoDate: z.string(),
  startTime: z.string(),
  childName: z.string(),
  childAgeMonths: z.number(),
  status: z.enum(DEMO_STATUSES),
  bookedVia: z.enum(['ADMIN', 'WEBSITE', 'WHATSAPP']),
  cancelReason: z.string().nullable(),
  markedBy: z.string().nullable(),
  markedAt: z.date().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const leadDetailSchema = leadViewSchema.extend({
  activities: z.array(activitySchema),
  demos: z.array(demoSchema),
});

export const leadCountsSchema = z.object({
  total: z.number(),
  open: z.number(),
  stale: z.number(),
  priority: z.number(),
  byStage: z.record(z.enum(STAGES), z.number()),
});
