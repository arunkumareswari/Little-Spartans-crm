import { z } from 'zod';
import { pageSchema } from '../../core/pagination.js';
import { isoDate, uuid } from '../scheduling/scheduling.schemas.js';

/** Request/response shapes for kids, parents and enrolments (plan 03, section 6). */

export const RELATIONSHIPS = ['MOTHER', 'FATHER', 'GUARDIAN', 'OTHER'] as const;
export const GENDERS = ['FEMALE', 'MALE', 'OTHER'] as const;
export const PHASES = ['PENDING', 'UPCOMING', 'RUNNING', 'ENDED', 'WITHDRAWN'] as const;
export const FLAGS = ['specialNeeds', 'outsideAgeBand', 'reEnrolled', 'endingSoon'] as const;
export const CONSENT_PURPOSES = ['DATA_PROCESSING', 'PHOTO_VIDEO_CAPTURE', 'WHATSAPP_UTILITY', 'WHATSAPP_MARKETING'] as const;

const name = z.string().trim().min(1, 'Enter a name').max(80);
const phone = z.string().trim().min(5, 'Enter a mobile number').max(20);
const optionalText = (max: number) => z.string().trim().max(max).nullish();

export const guardianInput = z.object({
  phone,
  fullName: name,
  relationship: z.enum(RELATIONSHIPS),
  email: z.string().trim().email('Enter a valid email').max(120).nullish().or(z.literal('')),
  isPrimary: z.boolean().optional(),
});

export const enrolNewKidBody = z.object({
  child: z.object({
    firstName: name,
    lastName: optionalText(80),
    dob: isoDate,
    gender: z.enum(GENDERS).nullish(),
    specialNeeds: z.boolean(),
    specialNeedsNotes: optionalText(2000),
    medicalNotes: optionalText(2000),
  }),
  guardians: z.array(guardianInput).min(1).max(2),
  /** Enrolling a lead (L-12): the lead is marked Converted in the same transaction. */
  leadId: uuid.optional(),
  /** Only what the parent really gave; nothing is asked at enrolment, so it is usually left out (K-10). */
  consent: z.object({ dataProcessing: z.boolean().default(false), photoVideo: z.boolean().default(false), whatsapp: z.boolean().default(false), whatsappMarketing: z.boolean().default(false), evidenceNote: optionalText(200) }).default({}),
  enrolment: z.object({
    batchId: uuid,
    startDate: isoDate,
    /** The membership plan: with the program it decides the number of classes. */
    planId: uuid.optional(),
    sessionsTotal: z.number().int().min(1).max(200).optional(),
    ageBandOverrideReason: optionalText(300),
    paymentNote: optionalText(200),
    /** true: the pack waits for the first payment and is activated afterwards (seat held, not on class lists). */
    pending: z.boolean().default(false),
  }),
});

export const addEnrolmentBody = z.object({
  batchId: uuid,
  startDate: isoDate.optional(),
  planId: uuid.optional(),
  sessionsTotal: z.number().int().min(1).max(200).optional(),
  renewalOfId: uuid.optional(),
  renewalVersion: z.number().int().optional(),
  ageBandOverrideReason: optionalText(300),
  paymentNote: optionalText(200),
  /** true: waits for the payment, then is activated (as for a new kid). */
  pending: z.boolean().default(false),
});

export const previewBody = z
  .object({ batchId: uuid, startDate: isoDate, planId: uuid.optional(), sessionsTotal: z.number().int().min(1).max(200).optional(), dob: isoDate.optional(), childId: uuid.optional() })
  .refine((b) => b.dob || b.childId, { message: 'Give the date of birth or an existing kid', path: ['dob'] });

export const updateKidBody = z.object({
  firstName: name.optional(),
  lastName: optionalText(80),
  dob: isoDate.optional(),
  gender: z.enum(GENDERS).nullish(),
  specialNeeds: z.boolean().optional(),
  ageBandOverrideReason: optionalText(300),
});

export const withdrawBody = z.object({
  confirm: z.literal(true),
  reason: z.string().trim().min(3, 'Please give a reason').max(500),
  effectiveDate: isoDate,
  version: z.number().int(),
});

export const addGuardianBody = z.object({ phone, fullName: name, relationship: z.enum(RELATIONSHIPS), email: guardianInput.shape.email });

export const updateGuardianBody = z.object({
  fullName: name.optional(),
  email: guardianInput.shape.email,
  relationship: z.enum(RELATIONSHIPS).optional(),
  isPrimary: z.literal(true).optional(),
  phone: z.object({ value: phone, confirm: z.literal(true), reason: z.string().trim().min(3).max(500) }).optional(),
});

export const recordConsentBody = z.object({ purpose: z.enum(CONSENT_PURPOSES), parentId: uuid.optional(), evidenceNote: optionalText(200) });
/** The parent's answer now, for each kind of WhatsApp message. */
export const whatsappConsentBody = z.object({ utility: z.boolean(), marketing: z.boolean() });
export const sensitiveBody = z.object({ specialNeedsNotes: z.string().max(2000).optional(), medicalNotes: z.string().max(2000).optional() });

export const kidListQuery = z.object({
  search: z.string().trim().max(60).optional(),
  centerId: uuid.optional(),
  programId: uuid.optional(),
  phase: z.enum(PHASES).optional(),
  flag: z.enum(FLAGS).optional(),
  page: z.coerce.number().int().min(1).default(1),
  // Larger than other lists: the server reads every matching kid for any page, and the web screens need them all.
  limit: z.coerce.number().int().min(1).max(5000).default(20),
});
export const kidSummaryQuery = kidListQuery.pick({ search: true, centerId: true, programId: true });
export const lookupQuery = z.object({ phone: z.string().trim().min(1).max(20) });
export const kidParams = z.object({ id: uuid });
export const guardianParams = z.object({ id: uuid, parentId: uuid });
export const consentParams = z.object({ id: uuid, consentId: uuid });

const ref = z.object({ id: uuid, name: z.string() });

export const enrolmentViewSchema = z.object({
  id: uuid,
  program: ref,
  center: ref,
  batch: ref,
  plan: ref.nullable(),
  phase: z.enum(PHASES),
  termNo: z.number().int(),
  sessionsTotal: z.number().int(),
  compensationMax: z.number().int().nullable(),
  sessionsLeft: z.number().int().nullable(),
  startDate: isoDate,
  firstSessionDate: isoDate,
  endDate: isoDate, classesEnd: isoDate, dueDate: isoDate,
  endingSoon: z.boolean(),
  /** When it joined the classes: for a renewal, the day it was renewed. */
  activatedAt: z.date(),
  ageBandOverrideReason: z.string().nullable(),
  paymentNote: z.string().nullable(),
  paid: z.boolean().optional(),
  withdrawnOn: isoDate.nullable(),
  withdrawReason: z.string().nullable(),
  renewalOfId: uuid.nullable(),
  renewedById: uuid.nullable(),
  version: z.number().int(),
});

export const kidRowSchema = z.object({
  id: uuid,
  code: z.string(),
  firstName: z.string(),
  lastName: z.string().nullable(),
  gender: z.string().nullable(),
  ageMonths: z.number().int(),
  specialNeeds: z.boolean(),
  flags: z.array(z.enum(FLAGS)),
  primaryGuardian: z.object({ name: z.string(), phoneE164: z.string() }).nullable(),
  current: enrolmentViewSchema.nullable(),
});
export const kidPageSchema = pageSchema(kidRowSchema);
/** Who is in which class, for staff who may not see parents: no contacts, fees or notes. */
const named = z.object({ id: uuid, name: z.string() });
export const classKidPageSchema = pageSchema(kidRowSchema.pick({ id: true, code: true, firstName: true, lastName: true, gender: true, ageMonths: true }).extend({
  current: z.object({ phase: z.enum(PHASES), startDate: isoDate, endDate: isoDate, withdrawnOn: isoDate.nullable(), renewalOfId: uuid.nullable(), center: named, program: named, batch: named }).nullable(),
}));
export const kidSummarySchema = z.object({ running: z.number().int(), endingSoon: z.number().int(), upcoming: z.number().int() });

export const kidDetailSchema = z.object({
  id: uuid,
  code: z.string(),
  firstName: z.string(),
  lastName: z.string().nullable(),
  dob: isoDate,
  gender: z.string().nullable(),
  ageMonths: z.number().int(),
  specialNeeds: z.boolean(),
  flags: z.array(z.enum(FLAGS)),
  guardians: z.array(z.object({ id: uuid, fullName: z.string(), phoneE164: z.string(), email: z.string().nullable(), relationship: z.string(), isPrimary: z.boolean(), whatsappOptIn: z.boolean(), whatsappMarketingOptIn: z.boolean() })),
  consents: z.array(z.object({ id: uuid, parentId: uuid, purpose: z.enum(CONSENT_PURPOSES), method: z.string(), policyVersion: z.string(), evidenceNote: z.string().nullable(), grantedAt: z.date(), withdrawnAt: z.date().nullable() })),
  enrolments: z.array(enrolmentViewSchema),
  lead: z.object({ id: uuid, code: z.string() }).nullable(),
});

export const classDaySchema = z.object({
  date: isoDate,
  startTime: z.string(),
  endTime: z.string(),
  status: z.enum(['SCHEDULED', 'PRESENT', 'ABSENT', 'NOT_MARKED', 'HOLIDAY', 'CANCELLED', 'COMPENSATION']),
  number: z.number().int().nullable(),
  sessionId: uuid.nullable(),
  coaches: z.array(z.string()),
  /** The batch and centre of a compensation class. */
  place: z.string().nullable(),
});

export const previewSchema = z.object({
  firstSessionDate: isoDate.nullable(),
  endDate: isoDate.nullable(),
  sessionsTotal: z.number().int(),
  ageMonths: z.number().int(),
  ageBand: z.object({ min: z.number().int(), max: z.number().int() }),
  outsideAgeBand: z.boolean(),
  seatsLeft: z.number().int().nullable(),
  problems: z.array(z.object({ code: z.string(), message: z.string(), details: z.unknown().optional() })),
});

export const lookupSchema = z.union([
  z.object({ found: z.literal(false) }),
  z.object({ found: z.literal(true), parentId: uuid, fullName: z.string(), relationship: z.string(), kids: z.array(z.object({ id: uuid, code: z.string(), firstName: z.string() })) }),
]);
export const sensitiveSchema = z.object({ specialNeedsNotes: z.string().nullable(), medicalNotes: z.string().nullable() });
