import { todayIst } from '../../lib/dates';
import { fieldErrorFor } from '../auth/errors';
import type { EnrolKidInput, Gender, Relationship } from './api';

export interface GuardianForm {
  phone: string;
  fullName: string;
  relationship: Relationship;
  email: string;
  /** Set when the phone already belongs to a parent: the name is then fixed (K-04). */
  existing: { fullName: string; kids: { id: string; code: string; firstName: string }[] } | null;
  phoneProblem: string | null;
}

export interface EnrolForm {
  firstName: string;
  lastName: string;
  dob: string;
  gender: Gender | '';
  specialNeeds: boolean;
  specialNeedsNotes: string;
  medicalNotes: string;
  guardians: GuardianForm[];
  primaryIndex: number;
  centerId: string;
  batchId: string;
  startDate: string;
  sessionsTotal: string;
  ageBandOverrideReason: string;
  paymentNote: string;
  dataProcessing: boolean;
  photoVideo: boolean;
  whatsapp: boolean;
  evidenceNote: string;
}

export const blankGuardian = (): GuardianForm => ({ phone: '', fullName: '', relationship: 'MOTHER', email: '', existing: null, phoneProblem: null });

export const blankEnrolForm = (): EnrolForm => ({
  firstName: '', lastName: '', dob: '', gender: '', specialNeeds: false, specialNeedsNotes: '', medicalNotes: '',
  guardians: [blankGuardian()], primaryIndex: 0,
  centerId: '', batchId: '', startDate: todayIst(), sessionsTotal: '', ageBandOverrideReason: '', paymentNote: '',
  dataProcessing: false, photoVideo: false, whatsapp: false, evidenceNote: '',
});

const blankToNull = (v: string) => (v.trim() ? v.trim() : null);

export function toEnrolInput(f: EnrolForm): EnrolKidInput {
  return {
    child: {
      firstName: f.firstName.trim(), lastName: blankToNull(f.lastName), dob: f.dob, gender: f.gender || null, specialNeeds: f.specialNeeds,
      specialNeedsNotes: blankToNull(f.specialNeedsNotes), medicalNotes: blankToNull(f.medicalNotes),
    },
    guardians: f.guardians.map((g, i) => ({ phone: g.phone.trim(), fullName: g.fullName.trim(), relationship: g.relationship, email: blankToNull(g.email), isPrimary: i === f.primaryIndex })),
    consent: { dataProcessing: f.dataProcessing, photoVideo: f.photoVideo, whatsapp: f.whatsapp, evidenceNote: blankToNull(f.evidenceNote) },
    enrolment: {
      batchId: f.batchId, startDate: f.startDate, ...(f.sessionsTotal ? { sessionsTotal: Number(f.sessionsTotal) } : {}),
      ageBandOverrideReason: blankToNull(f.ageBandOverrideReason), paymentNote: blankToNull(f.paymentNote),
    },
  };
}

export type Step = 1 | 2 | 3 | 4;
export const STEP_TITLES: Record<Step, string> = { 1: 'Kid', 2: 'Parents', 3: 'Class', 4: 'Consent' };

/** Field error whether the server wrote the path as "child/dob" or "child.dob". */
export function kidFieldError(error: unknown, path: string): string | undefined {
  return fieldErrorFor(error, path) ?? fieldErrorFor(error, path.replaceAll('/', '.'));
}

/** The earliest step that contains a field the server complained about. */
export function stepOfError(error: unknown): Step | null {
  const probes: [Step, string[]][] = [
    [1, ['child/firstName', 'child/lastName', 'child/dob', 'child/gender']],
    [2, ['guardians', 'guardians/0/phone', 'guardians/0/fullName', 'guardians/0/email', 'guardians/1/phone', 'guardians/1/fullName', 'guardians/1/email']],
    [3, ['enrolment/batchId', 'enrolment/startDate', 'enrolment/sessionsTotal', 'enrolment/ageBandOverrideReason']],
  ];
  return probes.find(([, paths]) => paths.some((p) => kidFieldError(error, p)))?.[0] ?? null;
}

export function ageAt(dob: string, onDate: string): number {
  const [dy, dm, dd] = dob.split('-').map(Number) as [number, number, number];
  const [oy, om, od] = onDate.split('-').map(Number) as [number, number, number];
  return (oy - dy) * 12 + (om - dm) - (od < dd ? 1 : 0);
}

/** Sets one field. Pass a function to update from the latest value (needed after async work such as the parent lookup). */
export type SetField = <K extends keyof EnrolForm>(key: K, value: EnrolForm[K] | ((previous: EnrolForm[K]) => EnrolForm[K])) => void;
