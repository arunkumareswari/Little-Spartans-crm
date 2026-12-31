import type { Page } from '../../core/pagination.js';
import type { RoleName } from '../../core/permissions.js';

export const COACH_STATUSES = ['ACTIVE', 'ON_LEAVE', 'LEFT'] as const;
export type CoachStatus = (typeof COACH_STATUSES)[number];
export const EMPLOYMENT_TYPES = ['FULL_TIME', 'PART_TIME', 'FREELANCE'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];
/** C-03: the roles a coach can be onboarded with. */
export const COACH_ROLES = ['COACH', 'SUPER_COACH'] as const satisfies readonly RoleName[];
export type CoachRole = (typeof COACH_ROLES)[number];
export type CoachGender = 'FEMALE' | 'MALE' | 'OTHER';

/** A coach profile joined with the login it belongs to. */
export interface CoachRecord {
  id: string;
  userId: string;
  code: string;
  fullName: string;
  email: string | null;
  phoneE164: string | null;
  userStatus: 'INVITED' | 'ACTIVE' | 'SUSPENDED';
  roles: RoleName[];
  lastLoginAt: Date | null;
  dob: string | null;
  gender: CoachGender | null;
  address: string | null;
  whatsappE164: string | null;
  specialization: string | null;
  experienceYears: number;
  qualifications: string | null;
  certification: string | null;
  skills: string[];
  employmentType: EmploymentType;
  joinedOn: string;
  status: CoachStatus;
  leftOn: string | null;
  leftReason: string | null;
  version: number;
  createdAt: Date;
  /** Changes with every new photo (so a browser reloads it); null without one. */
  photoRef: string | null;
}

export interface NewCoach {
  userId: string;
  code: string;
  dob: string | null;
  gender: CoachGender | null;
  address: string | null;
  whatsappE164: string | null;
  specialization: string | null;
  experienceYears: number;
  qualifications: string | null;
  certification: string | null;
  skills: string[];
  employmentType: EmploymentType;
  joinedOn: string;
  createdBy: string;
}

/** Fields of the profile an edit can change (the login name and mobile are changed on the user). */
export interface CoachEdit {
  code?: string;
  dob?: string | null;
  gender?: CoachGender | null;
  address?: string | null;
  whatsappE164?: string | null;
  specialization?: string | null;
  experienceYears?: number;
  qualifications?: string | null;
  certification?: string | null;
  skills?: string[];
  employmentType?: EmploymentType;
  joinedOn?: string;
}

export interface CoachFilter {
  page: number;
  limit: number;
  search?: string | undefined;
  status?: CoachStatus | undefined;
  role?: RoleName | undefined;
  /** A coach only ever lists themselves (BR-26 scope). */
  onlyUserId?: string | undefined;
}

export type SensitiveField = 'aadhaar' | 'pan' | 'bankAccount' | 'ifsc' | 'bankName' | 'branch' | 'accountHolder';
/** The encrypted KYC columns, one per field. `undefined` = untouched on write, `null` = cleared. */
export type SensitiveBlobs = { [K in SensitiveField]?: Uint8Array | null };

export type CoachPage = Page<CoachRecord>;
