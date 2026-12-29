// Kids API <-> the shape the Students page already uses (the page keeps its look; only the data source changes).
import { DAYS, parseDays } from '../programs/batchPageAdapter';
import { formatPhone } from '../enquiries/enquiryAdapter';

const GENDER_TO_UI = { MALE: 'Male', FEMALE: 'Female', OTHER: 'Other' };
export const GENDER_TO_API = { Male: 'MALE', Female: 'FEMALE', Other: 'OTHER' };

/** Derived from the enrolment phase, never stored (K-40). */
const PHASE_TO_STATUS = { PENDING: 'Pending Payment', UPCOMING: 'Active', RUNNING: 'Active', ENDED: 'Ended', WITHDRAWN: 'Withdrawn' };
export const NOT_ENROLLED = 'Not enrolled';

export const fullName = (kid) => [kid.firstName, kid.lastName].filter(Boolean).join(' ');

/** Splits "Aarav Kumar" into the two name fields the server keeps. */
export function splitName(name) {
  const [firstName, ...rest] = String(name || '').trim().split(/\s+/);
  return { firstName, lastName: rest.join(' ') || null };
}

/** One row of GET /kids. `id` is the kid code (what the page shows); `uuid` is the real id for API calls. */
/** "Gamers Mon/Fri" with days [1, 5] -> { name: 'Gamers', days: 'Mon/Fri' }. Days written in the name are not shown twice. */
export function splitBatchName(name, days = []) {
  const last = name.trim().split(/\s+/).pop();
  const repeated = days.length > 0 && parseDays(last).join() === days.join();
  return {
    name: (repeated && name.trim().slice(0, -last.length).trim()) || name,
    days: days.map((d) => DAYS[d - 1]).join('/'),
  };
}

export function toUiStudent(kid) {
  const current = kid.current;
  return {
    id: kid.code,
    uuid: kid.id,
    name: fullName(kid),
    age: Math.floor(kid.ageMonths / 12),
    ageMonths: kid.ageMonths,
    gender: GENDER_TO_UI[kid.gender] || '',
    program: current ? current.program.name : '',
    programId: current ? current.program.id : '',
    center: current ? current.center.name.toUpperCase() : '',
    centerId: current ? current.center.id : '',
    batchId: current ? current.batch.id : '',
    batchName: current ? current.batch.name : '',
    parentName: kid.primaryGuardian ? kid.primaryGuardian.name : '',
    parentPhone: kid.primaryGuardian ? formatPhone(kid.primaryGuardian.phoneE164) : '',
    // No current enrolment: shown as "Not enrolled" and counted with the inactive kids, never as Active.
    status: current ? PHASE_TO_STATUS[current.phase] : NOT_ENROLLED,
    phase: current ? current.phase : null,
    joinDate: current ? current.startDate : '',
    sessionsLeft: current ? current.sessionsLeft : null,
    sessionsTotal: current ? current.sessionsTotal : null,
    endDate: current ? current.dueDate || current.endDate : '',
    enrolmentId: current ? current.id : null,
    planName: current?.plan?.name || '',
    // The plan is ending or over and no next one is entered yet.
    canRenew: Boolean(current && !current.renewedById && (current.phase === 'ENDED' || current.endingSoon)),
    enrolmentVersion: current ? current.version : null,
    specialNeeds: kid.specialNeeds,
    flags: kid.flags,
    // Fees, ranks and badges belong to other modules that are not on the server yet: shown as empty, not made up.
    feeStatus: '',
    rank: '',
    badges: [],
    medicalNote: '',
    parentEmail: '',
    enquiryId: '',
  };
}

/** Fills in what only GET /kids/:id (and the medical notes) know. */
export function withDetail(student, detail, sensitive) {
  const primary = detail.guardians.find((g) => g.isPrimary) || detail.guardians[0] || null;
  return {
    ...student,
    dob: detail.dob,
    parentId: primary ? primary.id : '',
    parentEmail: primary ? primary.email || '' : '',
    enquiryId: detail.lead ? detail.lead.code : '',
    leadId: detail.lead ? detail.lead.id : '',
    medicalNote: sensitive ? sensitive.medicalNotes || '' : student.medicalNote,
    medicalLocked: !sensitive,
  };
}
