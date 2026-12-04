// Batches API <-> the shape the Training Batches page uses.
export const DAY_OPTIONS = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 7, label: 'Sun' },
];
const DAY_LABEL = Object.fromEntries(DAY_OPTIONS.map((d) => [d.value, d.label]));
const STATUS_TO_UI = { ACTIVE: 'Active', PAUSED: 'Paused', CLOSED: 'Closed' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const years = (months) => String(Math.round((months / 12) * 10) / 10);

/** "3.5 - 5 Yrs" from the program's age band. */
export const ageGroupOf = (program) => `${years(program.minAgeMonths)} - ${years(program.maxAgeMonths)} Yrs`;

/** "01 Dec 2026" from "2026-12-01" (no timezone maths). */
export function formatIsoDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`;
}

export function todayLocalIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function ageInYears(dobIso) {
  if (!dobIso) return null;
  const [y, m, d] = dobIso.split('-').map(Number);
  const now = new Date();
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age -= 1;
  return age;
}

export function toUiTrainingBatch(b) {
  return {
    id: b.id,
    name: b.name,
    center: b.center.name,
    centerId: b.centerId,
    program: b.program.name,
    programId: b.programId,
    ageGroup: ageGroupOf(b.program),
    capacity: b.capacity,
    enrolled: b.enrolled,
    status: STATUS_TO_UI[b.status] || b.status,
    daysOfWeek: b.daysOfWeek,
    days: b.daysOfWeek.map((d) => DAY_LABEL[d]).join(' / '),
    startTime: b.startTime,
    endTime: b.endTime,
    validFrom: b.validFrom,
    validTo: b.validTo || '',
    upcomingSessions: b.upcomingSessions,
  };
}

export function formFromBatch(b) {
  return {
    centerId: b.centerId,
    programId: b.programId,
    name: b.name,
    capacity: String(b.capacity),
    daysOfWeek: b.daysOfWeek,
    startTime: b.startTime,
    endTime: b.endTime,
    validFrom: b.validFrom,
    validTo: b.validTo,
    reason: '',
  };
}

export function toCreateBody(form) {
  const name = form.name.trim();
  return {
    programId: form.programId,
    centerId: form.centerId,
    ...(name ? { name } : {}),
    daysOfWeek: [...form.daysOfWeek].sort((a, b) => a - b),
    startTime: form.startTime,
    endTime: form.endTime,
    capacity: Number(form.capacity),
    validFrom: form.validFrom,
    validTo: form.validTo || null,
  };
}

/** Only the fields that changed, so an edit never rewrites what it did not touch. */
export function toUpdateBody(original, form) {
  const body = {};
  const next = toCreateBody(form);
  if (next.programId !== original.programId) body.programId = next.programId;
  if (next.centerId !== original.centerId) body.centerId = next.centerId;
  if (next.name && next.name !== original.name) body.name = next.name;
  if (next.daysOfWeek.join(',') !== original.daysOfWeek.join(',')) body.daysOfWeek = next.daysOfWeek;
  if (next.startTime !== original.startTime) body.startTime = next.startTime;
  if (next.endTime !== original.endTime) body.endTime = next.endTime;
  if (next.capacity !== original.capacity) body.capacity = next.capacity;
  if (next.validFrom !== original.validFrom) body.validFrom = next.validFrom;
  if ((next.validTo || '') !== original.validTo) body.validTo = next.validTo;
  return body;
}
