// Maps API leads and demos to the shapes the existing Enquiries page already renders, and the form back to API bodies.
// The page keeps its look; only its data source changes (CLAUDE.md, frozen UI). Pure functions: no React, no fetch.
import { ENQUIRY_SOURCES } from '../../services/demoService';

const IST = 'Asia/Kolkata';

/** ISO timestamp -> `YYYY-MM-DD` on the IST calendar. */
export function istDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: IST });
}

/** `+919876543210` -> `+91 98765 43210`. */
export function formatPhone(e164) {
  const digits = String(e164 || '').replace(/^\+91/, '');
  return digits.length === 10 ? `+91 ${digits.slice(0, 5)} ${digits.slice(5)}` : String(e164 || '');
}

const GENDER_TO_UI = { MALE: 'Male', FEMALE: 'Female', OTHER: 'Other' };
const GENDER_TO_API = { Male: 'MALE', Female: 'FEMALE', Other: 'OTHER' };

const STAGE_TO_UI = {
  NEW: 'New',
  CONTACTED: 'Follow-up Required',
  DEMO_REQUESTED: 'Trial Scheduled',
  DEMO_ATTENDED: 'Trial Completed',
  DEMO_NO_SHOW: 'Follow-up Required',
  CONVERTED: 'Enrolled',
  LOST: 'Follow-up Required',
  CLOSED: 'Follow-up Required',
};

const DEMO_STATUS_TO_UI = {
  BOOKED: 'Scheduled',
  ATTENDED: 'Attended',
  NO_SHOW: 'No Show',
  CANCELLED: 'Cancelled',
  RESCHEDULED: 'Rescheduled',
};

const SOURCE_FALLBACK = {
  WEBSITE: ENQUIRY_SOURCES.WEBSITE,
  INSTAGRAM: ENQUIRY_SOURCES.INSTAGRAM,
  WHATSAPP: ENQUIRY_SOURCES.WHATSAPP,
  PHONE: ENQUIRY_SOURCES.MANUAL,
  WALK_IN: ENQUIRY_SOURCES.MANUAL,
  REFERRAL: ENQUIRY_SOURCES.OTHER,
};

/** The page shows what the admin picked (kept in `sourceRef`), otherwise a label for the API source. */
function sourceLabel(lead) {
  if (lead.source !== 'WEBSITE' && Object.values(ENQUIRY_SOURCES).includes(lead.sourceRef)) return lead.sourceRef;
  return SOURCE_FALLBACK[lead.source] || ENQUIRY_SOURCES.OTHER;
}

/** The status the page's funnel logic understands (see `resolveLeadStatus`). */
function statusFor(lead) {
  if (lead.stage === 'CONVERTED') return 'Converted';
  if (lead.stage === 'LOST' || lead.stage === 'CLOSED') return 'Lost';
  if (lead.isStale) return 'Stale';
  if (lead.stage === 'DEMO_ATTENDED') return 'Demo Attended';
  if (lead.stage === 'DEMO_REQUESTED') return 'Demo Requested';
  return 'Active';
}

/** @param {object} lead API lead  @param {object|null} liveDemo its BOOKED demo, if any */
export function toUiEnquiry(lead, liveDemo = null) {
  const center = (lead.centerName || '').toUpperCase();
  return {
    id: lead.id,
    fromApi: true,
    code: lead.code,
    version: lead.version,
    childName: lead.childName || '',
    childAge: lead.childAgeMonths == null ? '' : Math.floor(lead.childAgeMonths / 12),
    dob: lead.childDob || '',
    gender: GENDER_TO_UI[lead.childGender] || '',
    parentName: lead.parentName,
    phone: formatPhone(lead.phoneE164),
    email: lead.email || '',
    center,
    location: center,
    centerId: lead.preferredCenterId,
    interestedProgram: lead.programName || '',
    program: lead.programName || '',
    programId: lead.programInterestId,
    stage: STAGE_TO_UI[lead.stage] || 'New',
    status: statusFor(lead),
    isStale: Boolean(lead.isStale),
    isLost: lead.stage === 'LOST' || lead.stage === 'CLOSED',
    priorityFlag: lead.priorityFlag,
    whatsappConsent: Boolean(lead.whatsappConsentAt),
    whatsappMarketingConsent: Boolean(lead.whatsappMarketingConsentAt),
    demoId: liveDemo ? liveDemo.id : null,
    enquiryDate: istDate(lead.createdAt),
    createdAt: lead.createdAt,
    lastParentResponse: istDate(lead.lastResponseAt),
    source: sourceLabel(lead),
    notes: lead.notes || '',
    lostReason: lead.lostReason || '',
    assignedTo: 'Admissions Desk',
    trialDate: liveDemo ? liveDemo.demoDate : '-',
    demoTime: liveDemo ? liveDemo.startTime : '',
  };
}

const DAYS = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** A training batch as the enrol dialogs list it. */
export function toUiBatch(batch) {
  return {
    id: batch.id,
    name: batch.name,
    center: batch.center.name.toUpperCase(),
    program: batch.program.name,
    centerId: batch.centerId,
    programId: batch.programId,
    capacity: batch.capacity,
    minAgeMonths: batch.program.minAgeMonths ?? null,
    maxAgeMonths: batch.program.maxAgeMonths ?? null,
    days: batch.daysOfWeek,
    schedule: `${batch.daysOfWeek.map((d) => DAYS[d]).join('/')} ${batch.startTime}-${batch.endTime}`,
    timeSlot: `${batch.startTime}-${batch.endTime}`,
  };
}

/** The conversion stage shown on the Demo page. It is derived, never stored: the lead and the demo already say it. */
function conversionStageOf(demo, lead) {
  if (lead?.stage === 'CONVERTED') return 'Converted to Kid';
  if (demo.status === 'NO_SHOW' && lead && (lead.stage === 'LOST' || lead.stage === 'CLOSED')) return 'Not Converted';
  if (demo.status === 'ATTENDED') return lead && (lead.stage === 'LOST' || lead.stage === 'CLOSED') ? 'Not Converted' : 'Demo Attended';
  if (demo.status === 'NO_SHOW') return 'Demo Absent';
  if (demo.status === 'CANCELLED') return 'Not Converted';
  if (demo.rescheduleCount > 0) return 'Re-demo Requested'; // the parent asked for another day
  return 'Pending Demo';
}

/**
 * What staff see for a demo: the enquiry's own ID (the demo has no ID of its own on screen). A child who has had more
 * than one demo (a missed one booked again, another program) gets "ENQ-0004 · Demo 2".
 */
export const demoRef = (d) => `${d.displayId || d.code}${d.demoCount > 1 ? ` · Demo ${d.demoNo}` : ''}`;

/** Everyone who sees and can mark the demo: the class's coaches and the one the Admin gave it to. */
export const demoCoaches = (demo) => [...new Set([...(demo.classCoaches || []).map((c) => c.fullName), ...(demo.coachName ? [demo.coachName] : [])])];

/** @param {object} demo API demo  @param {object|null} lead the API lead it belongs to (contact details) */
export function toUiDemo(demo, lead = null) {
  const center = (demo.centerName || '').toUpperCase();
  return {
    id: demo.id,
    code: demo.code,
    enquiryId: demo.leadId,
    coachId: demo.coachId,
    // The coach given by the Admin, or else every coach of the class the demo joins.
    coachName: demo.coachName || demoCoaches(demo).join(', '),
    conversionStatus: conversionStageOf(demo, lead),
    convertedToStudent: lead?.stage === 'CONVERTED',
    enquiryCode: lead ? lead.code : '',
    displayId: lead ? lead.code : demo.code,
    demoNo: 1,
    demoCount: 1,
    rescheduleCount: demo.rescheduleCount || 0,
    email: lead?.email || '',
    gender: GENDER_TO_UI[lead?.childGender] || '',
    dob: lead?.childDob || '',
    centerId: demo.centerId,
    programId: demo.programId,
    childName: demo.childName,
    childAge: Math.floor(demo.childAgeMonths / 12),
    parentName: demo.parentName,
    phone: formatPhone(demo.phoneE164),
    location: center,
    center,
    program: demo.programName,
    demoDate: demo.demoDate,
    demoTime: demo.startTime,
    status: DEMO_STATUS_TO_UI[demo.status] || demo.status,
    notes: lead?.notes || '',
    cancelReason: demo.cancelReason || '',
  };
}

const ACTIVITY_TYPE_TO_UI = {
  CALL: 'Phone Call',
  NOTE: 'Note',
  WHATSAPP_OUT: 'WhatsApp Initiated',
  WHATSAPP_IN: 'WhatsApp Reply',
  STAGE_CHANGE: 'Status Changed',
  SYSTEM: 'Lead Created',
};

export function toUiActivity(activity) {
  return {
    id: activity.id,
    type: ACTIVITY_TYPE_TO_UI[activity.type] || 'Note',
    description: activity.body || '',
    author: activity.actorUserId ? 'Admin Desk' : 'System',
    timestamp: activity.occurredAt,
  };
}

/** The follow-up modal and the quick note buttons pick a UI activity type; the API stores one of four kinds. */
export function toActivityKind(uiType) {
  if (/call/i.test(uiType)) return 'CALL';
  if (/whatsapp/i.test(uiType)) return 'WHATSAPP_OUT';
  return 'NOTE';
}

const byName = (list, name) => list.find((item) => item.name.trim().toLowerCase() === String(name || '').trim().toLowerCase());

/** Resolves the names the form holds to API ids (`null` when nothing is picked). */
export function resolveRefs(form, { centers, programs }) {
  return {
    centerId: byName(centers, form.center)?.id ?? null,
    programId: byName(programs, form.interestedProgram)?.id ?? null,
  };
}

function ageFields(form) {
  if (form.dob) return { childDob: form.dob };
  const years = parseInt(form.childAge, 10);
  return Number.isFinite(years) ? { childAgeMonths: years * 12 } : {};
}

/** Body for POST /leads (a lead typed in at the desk). */
export function toCreateBody(form, refs) {
  return {
    source: sourceToApi(form.source),
    sourceRef: form.source || null,
    parentName: form.parentName,
    phone: form.phone,
    email: form.email || null,
    childName: form.childName || null,
    childGender: GENDER_TO_API[form.gender] || null,
    programId: refs.programId,
    centerId: refs.centerId,
    message: form.notes || null,
    whatsappConsent: form.whatsappConsent === true,
    whatsappMarketingConsent: form.whatsappMarketingConsent === true,
    ...ageFields(form),
  };
}

/** Body for PATCH /leads/:id. The phone number is not editable (it identifies the lead). */
export function toUpdateBody(form, refs, version) {
  return {
    version,
    parentName: form.parentName,
    email: form.email || null,
    childName: form.childName || null,
    childGender: GENDER_TO_API[form.gender] || null,
    programInterestId: refs.programId,
    preferredCenterId: refs.centerId,
    notes: form.notes || null,
    // Only from a form that shows the boxes: any other edit must not take the consent back.
    ...(typeof form.whatsappConsent === 'boolean' ? { whatsappConsent: form.whatsappConsent } : {}),
    ...(typeof form.whatsappMarketingConsent === 'boolean' ? { whatsappMarketingConsent: form.whatsappMarketingConsent } : {}),
    ...ageFields(form),
  };
}

export function sourceToApi(label) {
  switch (label) {
    case ENQUIRY_SOURCES.INSTAGRAM:
      return 'INSTAGRAM';
    case ENQUIRY_SOURCES.WHATSAPP:
      return 'WHATSAPP';
    case ENQUIRY_SOURCES.MANUAL:
      return 'WALK_IN';
    case ENQUIRY_SOURCES.WEBSITE:
      return 'PHONE'; // typed in by the admin; the web form itself creates WEBSITE leads
    default:
      return 'REFERRAL';
  }
}

/** The API stores phones as +91XXXXXXXXXX: compare ignoring spaces. */
export const samePhone = (a, b) => String(a || '').replace(/\D/g, '').slice(-10) === String(b || '').replace(/\D/g, '').slice(-10);

/** The child's age in whole months on `today` (yyyy-mm-dd): from the date of birth, else the age in years. */
export function childAgeMonths({ dob, childAge }, today) {
  if (dob) {
    const [dy, dm, dd] = dob.split('-').map(Number);
    const [ty, tm, td] = today.split('-').map(Number);
    return (ty - dy) * 12 + (tm - dm) - (td < dd ? 1 : 0);
  }
  const years = parseInt(childAge, 10);
  return Number.isFinite(years) ? years * 12 : null;
}

/** True when the program is for this age and runs at this centre. Not known yet = fits; a program without centres runs at all. */
export function programFits(program, ageMonths, centerId) {
  return !ageBandProblem(program, ageMonths) && (!centerId || !program.centerIds?.length || program.centerIds.includes(centerId));
}

/** The programs to offer for this age at this centre. A program already chosen stays in the list. */
export function programsFor(programs, { ageMonths, centerId, chosen = '' }) {
  return programs.filter((p) => p.name === chosen || programFits(p, ageMonths, centerId));
}

const yearsLabel = (months) => String(Math.round((months / 12) * 10) / 10);

/**
 * Why this child cannot take a demo in this program (the server's rule: min <= age < max), or null when they can
 * or the age or program is not known yet.
 */
export function ageBandProblem(program, ageMonths) {
  if (!program || ageMonths == null || program.minAgeMonths == null || program.maxAgeMonths == null) return null;
  if (ageMonths >= program.minAgeMonths && ageMonths < program.maxAgeMonths) return null;
  return `${program.name} is for ages ${yearsLabel(program.minAgeMonths)}-${yearsLabel(program.maxAgeMonths)} years; this kid is ${yearsLabel(ageMonths)}. Pick a program that fits to book a demo.`;
}
