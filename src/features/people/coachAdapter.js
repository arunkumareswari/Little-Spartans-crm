// Coaches API <-> the shape the Coach Management page already uses (the page keeps its look; only the data source changes).
import { formatPhone } from '../enquiries/enquiryAdapter';
import { GENDER_TO_API } from './kidAdapter';

const GENDER_TO_UI = { MALE: 'Male', FEMALE: 'Female', OTHER: 'Other' };
const STATUS_TO_UI = { ACTIVE: 'Active', ON_LEAVE: 'On Leave', LEFT: 'Inactive' };

const AUDIT_LABEL = {
  'coach.create': 'Coach onboarded',
  'coach.update': 'Profile updated',
  'coach.deactivate': 'Coach deactivated',
  'coach.reactivate': 'Coach reactivated',
  'coach.sensitive_update': 'Bank / KYC details changed',
  VIEW_SENSITIVE: 'Bank / KYC details revealed',
};

const skillList = (text) =>
  String(text || '')
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);

const blankToNull = (value) => {
  const text = String(value ?? '').trim();
  return text === '' ? null : text;
};

/** One coach of GET /coaches. `id` is the coach code (what the page shows); `uuid` is the real id for API calls. */
export function toUiCoach(c) {
  return {
    id: c.code,
    uuid: c.id,
    userId: c.userId,
    version: c.version,
    name: c.fullName,
    phone: c.phoneE164 ? formatPhone(c.phoneE164) : '',
    whatsapp: c.whatsappE164 ? formatPhone(c.whatsappE164) : '',
    email: c.email || '',
    dob: c.dob || '',
    gender: GENDER_TO_UI[c.gender] || '',
    address: c.address || '',
    specialization: c.specialization || '',
    experienceYears: c.experienceYears,
    experience: `${c.experienceYears} Yrs`,
    certification: c.certification || '',
    sportsQualifications: c.qualifications || '',
    skills: (c.skills || []).join(', '),
    status: STATUS_TO_UI[c.status] || 'Active',
    leftOn: c.leftOn,
    leftReason: c.leftReason,
    userStatus: c.userStatus,
    roles: c.roles,
    lastLoginAt: c.lastLoginAt,
    // Not part of this module yet: shown as empty, never invented.
    photo: c.photoRef ? `/api/v1/coaches/${c.id}/photo?v=${c.photoRef}` : null,
    rating: null,
    activeBatches: null,
    documents: {},
  };
}

/** Bank block of the profile from the (masked or revealed) sensitive response. */
export function toUiBank(s) {
  if (!s) return null;
  return {
    accountHolderName: s.accountHolder || '',
    bankName: s.bankName || '',
    accountNumber: s.bankAccount || '',
    ifscCode: s.ifsc || '',
    branchName: s.branch || '',
    revealed: s.revealed,
    hasAny: s.hasAny,
  };
}

export function toUiAudit(items) {
  return (items || []).map((a) => ({
    action: AUDIT_LABEL[a.action] || a.action,
    performedBy: a.actorName ? `${a.actorName}${a.actorRole ? ` (${a.actorRole})` : ''}` : 'System',
    timestamp: a.createdAt,
    details: a.reason || '',
  }));
}

/** The wizard form as the POST /coaches body. */
export function toCreateBody(form) {
  return {
    fullName: form.name.trim(),
    email: form.email.trim().toLowerCase(),
    roles: [form.superCoach ? 'SUPER_COACH' : 'COACH'],
    ...(form.code?.trim() ? { code: form.code.trim().toUpperCase() } : {}),
    phone: form.phone.trim(),
    dob: blankToNull(form.dob),
    gender: GENDER_TO_API[form.gender] || null,
    address: blankToNull(form.address),
    whatsapp: blankToNull(form.whatsapp),
    specialization: blankToNull(form.specialization),
    experienceYears: Math.max(0, parseInt(form.experience, 10) || 0),
    qualifications: blankToNull(form.sportsQualifications),
    certification: blankToNull(form.certification),
    skills: skillList(form.skills),
  };
}

/** Only what the admin changed, so an edit never overwrites fields it did not touch. */
export function toUpdateBody(original, form) {
  const body = {};
  if (form.name.trim() !== original.name) body.fullName = form.name.trim();
  const code = form.code?.trim().toUpperCase();
  if (code && code !== original.id) body.code = code;
  if (form.phone.trim() !== original.phone) body.phone = form.phone.trim();
  if (form.dob !== original.dob) body.dob = blankToNull(form.dob);
  if (form.gender !== original.gender) body.gender = GENDER_TO_API[form.gender] || null;
  if (form.address.trim() !== original.address) body.address = blankToNull(form.address);
  if (form.whatsapp.trim() !== original.whatsapp) body.whatsapp = blankToNull(form.whatsapp);
  if (form.specialization !== original.specialization) body.specialization = blankToNull(form.specialization);
  const years = Math.max(0, parseInt(form.experience, 10) || 0);
  if (years !== original.experienceYears) body.experienceYears = years;
  if (form.sportsQualifications.trim() !== original.sportsQualifications) body.qualifications = blankToNull(form.sportsQualifications);
  if (form.certification.trim() !== original.certification) body.certification = blankToNull(form.certification);
  if (skillList(form.skills).join(', ') !== original.skills) body.skills = skillList(form.skills);
  return body;
}

/** Bank fields the admin filled in (blank = leave as is; the masked account number is never sent back). */
export function toBankBody(form, original = null) {
  const body = {};
  const set = (key, value, before) => {
    const text = String(value || '').trim();
    if (text !== '' && text !== (before || '')) body[key] = text;
  };
  set('accountHolder', form.accountHolderName, original?.accountHolderName);
  set('bankName', form.bankName, original?.bankName);
  set('bankAccount', form.accountNumber, null);
  set('ifsc', form.ifscCode, original?.ifscCode);
  set('branch', form.branchName, original?.branchName);
  return body;
}
