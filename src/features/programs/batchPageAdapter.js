// Training batches: API records <-> the fields of the Training Batches screen.
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const yearsOf = (months) => Math.round((months / 12) * 10) / 10;
/** A batch's ages are its program's: set once on the program, not typed per batch. */
const programAges = (program) =>
  program?.minAgeMonths == null || program?.maxAgeMonths == null ? '' : `${yearsOf(program.minAgeMonths)} - ${yearsOf(program.maxAgeMonths)} Yrs`;

/** "Mon, Wed, Fri", "Tue/Thu" or "Mon - Fri" -> ISO weekdays (Mon = 1). */
export function parseDays(text) {
  const value = String(text || '').toLowerCase();
  if (/daily|every ?day/.test(value)) return [1, 2, 3, 4, 5, 6, 7];
  if (/week ?days?/.test(value)) return [1, 2, 3, 4, 5];
  if (/week ?ends?/.test(value)) return [6, 7];
  const dayOf = (word) => DAYS.findIndex((d) => word.startsWith(d.toLowerCase())) + 1;
  const range = value.match(/^\s*([a-z]{3,})\s*(?:-|–|to)\s*([a-z]{3,})\s*$/);
  if (range) {
    const from = dayOf(range[1]);
    const to = dayOf(range[2]);
    return from && to >= from ? Array.from({ length: to - from + 1 }, (_, i) => from + i) : [];
  }
  const days = (value.match(/[a-z]{3,}/g) || []).map(dayOf);
  return days.length && days.every(Boolean) ? [...new Set(days)].sort((a, b) => a - b) : [];
}

/** "4:30 PM" or "16:30" -> "16:30"; null when it is not a time. */
export function to24h(text) {
  const m = String(text || '').trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])?\.?\s*(?:m\.?)?$/i);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2] || 0);
  const half = (m[3] || '').toLowerCase();
  if (half) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (half === 'p' ? 12 : 0);
  }
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function to12h(time) {
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export function toUiBatch(b, { coach } = {}) {
  const availableDays = b.daysOfWeek.map((d) => DAYS[d - 1]).join(', ');
  const startTime = to12h(b.startTime);
  const endTime = to12h(b.endTime);
  const schedule = `${availableDays} • ${startTime} - ${endTime}`;
  return {
    id: b.id,
    code: `BAT-${b.id.slice(-6).toUpperCase()}`,
    name: b.name,
    center: b.center.name,
    locationId: b.centerId,
    program: b.program.name,
    programId: b.programId,
    description: b.description || '',
    ageGroup: programAges(b.program),
    level: b.level || 'Beginner',
    capacity: b.capacity,
    validFrom: b.validFrom,
    validTo: b.validTo || '',
    daysOfWeek: b.daysOfWeek,
    sessionsPerTerm: b.sessionsPerTerm ?? null,
    kidsPerCoach: b.kidsPerCoach ?? null,
    coach1Id: b.defaultCoach?.id || '',
    coach2Id: b.defaultCoach2?.id || '',
    coach2: b.defaultCoach2?.name || '',
    enrolled: b.enrolled,
    waitlisted: b.waitlisted,
    availableDays,
    startTime,
    endTime,
    // "HH:MM" as the server keeps them, for time inputs.
    startTime24: b.startTime,
    endTime24: b.endTime,
    schedule,
    timing: schedule,
    // The batch's regular coach; a batch without one shows who takes most of its classes this month.
    coach: b.defaultCoach?.name || coach?.name || 'Unassigned',
    coachId: b.defaultCoach?.id || coach?.coachId || '',
    status: b.status === 'ACTIVE' ? 'Active' : 'Paused',
  };
}

/** The form as an API body; throws with a readable message when days or times cannot be read. */
export function toBatchBody(form) {
  const daysOfWeek = parseDays(form.availableDays);
  const startTime = to24h(form.startTime);
  const endTime = to24h(form.endTime);
  if (!daysOfWeek.length) throw new Error('Enter the days like "Mon, Wed, Fri".');
  if (!startTime || !endTime) throw new Error('Enter the times like "4:30 PM".');
  const whole = (value) => (value === '' || value == null ? null : Number(value));
  return {
    validFrom: form.validFrom,
    validTo: form.validTo || null,
    defaultCoachId: form.coach1Id || null,
    defaultCoach2Id: (form.coach1Id && form.coach2Id) || null,
    kidsPerCoach: whole(form.kidsPerCoach),
    sessionsPerTerm: whole(form.sessionsPerTerm),
    name: form.name.trim(),
    daysOfWeek,
    startTime,
    endTime,
    capacity: Number(form.capacity),
    description: form.description.trim() || null,
    ageLabel: null, // the program's ages are shown instead
    level: form.level || null,
  };
}

/** How many kids the batch's coaches can take at its ratio; null when no ratio is set. */
export function ratioLimit(kidsPerCoach, coachCount) {
  return kidsPerCoach ? kidsPerCoach * Math.max(1, coachCount) : null;
}
