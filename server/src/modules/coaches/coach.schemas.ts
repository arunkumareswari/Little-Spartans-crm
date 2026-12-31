import { z } from 'zod';
import { confirmedChangeSchema } from '../../core/pagination.js';
import { ROLES } from '../../core/permissions.js';
import { isoDate, uuid } from '../scheduling/scheduling.schemas.js';
import { COACH_ROLES, COACH_STATUSES, EMPLOYMENT_TYPES } from './coach.types.js';

const text = (max: number) => z.string().trim().max(max).nullish();
const GENDERS = ['FEMALE', 'MALE', 'OTHER'] as const;

export const idParams = z.object({ id: uuid });

const profileFields = {
  dob: isoDate.nullish(),
  gender: z.enum(GENDERS).nullish(),
  address: text(300),
  whatsapp: text(20),
  specialization: text(80),
  experienceYears: z.number().int().min(0).max(60).optional(),
  qualifications: text(500),
  certification: text(120),
  skills: z.array(z.string().trim().min(1).max(40)).max(40).optional(),
  employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
  joinedOn: isoDate.optional(),
};

/** The academy's own employee ID; no two coaches may share one. */
const employeeId = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9/-]{1,29}$/, 'Use letters, numbers, - or / (2 to 30 characters)');

export const createCoachInput = z.object({
  code: employeeId.optional(), // left out: the next LS-EMP number
  fullName: z.string().trim().min(2, 'Enter the coach name').max(120),
  email: z.string().trim().email('Enter a valid email').max(254),
  phone: z.string().trim().min(5, 'Enter a mobile number').max(20),
  roles: z.array(z.enum(COACH_ROLES)).min(1).max(2).default(['COACH']),
  ...profileFields,
});

export const updateCoachInput = z
  .object({
    version: z.number().int().min(1),
    code: employeeId.optional(),
    fullName: z.string().trim().min(2).max(120).optional(),
    phone: z.string().trim().min(5).max(20).optional(),
    ...profileFields,
  })
  .refine((b) => Object.keys(b).some((k) => k !== 'version'), 'Nothing to update');

export const coachListQuery = z.object({
  search: z.string().trim().max(60).optional(),
  status: z.enum(COACH_STATUSES).optional(),
  role: z.enum(ROLES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const coachSchema = z.object({
  photoRef: z.string().nullable(),
  id: uuid,
  userId: uuid,
  code: z.string(),
  fullName: z.string(),
  email: z.string().nullable(),
  phoneE164: z.string().nullable(),
  userStatus: z.enum(['INVITED', 'ACTIVE', 'SUSPENDED']),
  roles: z.array(z.enum(ROLES)),
  lastLoginAt: z.date().nullable(),
  dob: isoDate.nullable(),
  gender: z.enum(GENDERS).nullable(),
  address: z.string().nullable(),
  whatsappE164: z.string().nullable(),
  specialization: z.string().nullable(),
  experienceYears: z.number().int(),
  qualifications: z.string().nullable(),
  certification: z.string().nullable(),
  skills: z.array(z.string()),
  employmentType: z.enum(EMPLOYMENT_TYPES),
  joinedOn: isoDate,
  status: z.enum(COACH_STATUSES),
  leftOn: isoDate.nullable(),
  leftReason: z.string().nullable(),
  version: z.number().int(),
  createdAt: z.date(),
});

export const confirmedBody = confirmedChangeSchema;

export const auditItemSchema = z.object({
  id: uuid,
  action: z.string(),
  actorName: z.string().nullable(),
  actorRole: z.enum(ROLES).nullable(),
  reason: z.string().nullable(),
  details: z.unknown(),
  createdAt: z.date(),
});

export const sensitiveQuery = z.object({ reveal: z.enum(['true', 'false']).default('false').transform((v) => v === 'true') });

const kycText = z.string().trim().max(40).nullish();
export const sensitiveInput = confirmedChangeSchema.extend({
  aadhaar: kycText,
  pan: kycText,
  bankAccount: kycText,
  ifsc: kycText,
  bankName: z.string().trim().max(100).nullish(),
  branch: z.string().trim().max(100).nullish(),
  accountHolder: z.string().trim().max(100).nullish(),
});

const kycValue = z.string().nullable();
export const sensitiveSchema = z.object({
  aadhaar: kycValue,
  pan: kycValue,
  bankAccount: kycValue,
  ifsc: kycValue,
  bankName: kycValue,
  branch: kycValue,
  accountHolder: kycValue,
  revealed: z.boolean(),
  hasAny: z.boolean(),
});
