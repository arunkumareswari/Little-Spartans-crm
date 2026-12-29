import type { ChildStatus, ConsentMethod, ConsentPurpose, EnrolmentStatus, Gender, ProgramFamily, Relationship } from '@prisma/client';

/** Domain shapes for kids and enrolments. Dates are "YYYY-MM-DD" (IST); Prisma types never leave the repositories. */
export type { ChildStatus, ConsentMethod, ConsentPurpose, EnrolmentStatus, Gender, ProgramFamily, Relationship };

export interface ParentRecord {
  id: string;
  userId: string;
  fullName: string;
  phoneE164: string;
  email: string | null;
  relationship: Relationship;
  whatsappOptIn: boolean;
  whatsappMarketingOptIn: boolean;
}

export interface ChildRecord {
  id: string;
  code: string;
  firstName: string;
  lastName: string | null;
  dob: string;
  gender: Gender | null;
  specialNeeds: boolean;
  status: ChildStatus;
  createdAt: Date;
}

export interface GuardianLink {
  parent: ParentRecord;
  isPrimary: boolean;
  canConsent: boolean;
}

export interface ConsentRecord {
  id: string;
  childId: string;
  parentId: string;
  purpose: ConsentPurpose;
  policyVersion: string;
  method: ConsentMethod;
  evidenceNote: string | null;
  grantedAt: Date;
  withdrawnAt: Date | null;
}

export interface EnrolmentRecord {
  id: string;
  childId: string;
  batchId: string;
  programId: string;
  planId: string | null;
  renewalOfId: string | null;
  /** Set when a later term renews this one (a term is renewed at most once). */
  renewedById: string | null;
  termNo: number;
  paymentNote: string | null;
  startDate: string;
  firstSessionDate: string;
  baseEndDate: string;
  endDate: string;
  sessionsTotal: number;
  status: EnrolmentStatus;
  ageBandOverrideReason: string | null;
  withdrawnOn: string | null;
  withdrawReason: string | null;
  activatedAt: Date;
  version: number;
}

export interface EnrolmentWithContext extends EnrolmentRecord {
  /** The last class, make-ups counted; a renewal starts after it. */
  classesEnd: string;
  /** When the plan ends and the next fee is due (due-date.ts). */
  dueDate: string;
  program: { id: string; name: string; family: ProgramFamily; sessionsPerWeek: number; minAgeMonths: number; maxAgeMonths: number };
  batch: { id: string; name: string; daysOfWeek: number[]; startTime: string; endTime: string; centerId: string; validFrom: string; validTo: string | null; generatedThrough: string | null; capacity: number };
  center: { id: string; name: string };
  plan: { id: string; name: string; paidWeeks: number; extraWeeks: number; compensationAllowed: boolean } | null;
}

export interface NewEnrolment {
  leadId?: string | null;
  childId: string;
  batchId: string;
  programId: string;
  planId: string | null;
  renewalOfId: string | null;
  termNo: number;
  paymentNote: string | null;
  startDate: string;
  firstSessionDate: string;
  endDate: string;
  sessionsTotal: number;
  ageBandOverrideReason: string | null;
  /** PENDING: waits for the first payment (seat held, not on class lists). Default ACTIVE. */
  status?: 'ACTIVE' | 'PENDING';
}

export interface NewChild {
  code: string;
  firstName: string;
  lastName: string | null;
  dob: string;
  gender: Gender | null;
  specialNeeds: boolean;
  specialNeedsNotesEnc: Uint8Array | null;
  medicalNotesEnc: Uint8Array | null;
}

export interface NewParent {
  userId: string;
  fullName: string;
  phoneE164: string;
  email: string | null;
  relationship: Relationship;
  whatsappOptIn: boolean;
  whatsappMarketingOptIn: boolean;
}

export interface NewConsent {
  childId: string;
  parentId: string;
  purpose: ConsentPurpose;
  policyVersion: string;
  method: ConsentMethod;
  evidenceNote: string | null;
}

/** A kid with everything the list needs; derived fields are computed by the service. */
export interface KidWithEnrolments {
  child: ChildRecord;
  primaryGuardian: ParentRecord | null;
  enrolments: EnrolmentWithContext[];
}

export interface KidListFilter {
  search?: string | undefined;
  centerId?: string | undefined;
  programId?: string | undefined;
}
