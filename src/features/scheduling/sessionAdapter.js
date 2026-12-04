// Sessions API <-> the shape the Class Schedules page uses.
const STATUS_TO_UI = { SCHEDULED: 'Scheduled', HOLIDAY: 'Holiday', CANCELLED: 'Cancelled', RESCHEDULED: 'Rescheduled', COMPLETED: 'Completed' };
export const ROLE_LABEL = { COACH_1: 'Coach 1', COACH_2: 'Coach 2', COACH_3: 'Coach 3', DEMO: 'Demo', TRAINEE: 'Trainee' };
const HOLIDAY_LABEL = { PUBLIC: 'Public holiday', RAIN: 'Rain', OTHER: 'Holiday' };

/** "17:00" in India time from a UTC instant. */
export const istTime = (iso) => new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });

export function toUiSession(s, assignments = [], now = new Date()) {
  const coaches = assignments.map((a) => ({ assignmentId: a.id, id: a.coach.id, name: a.coach.name, role: a.role, roleLabel: ROLE_LABEL[a.role] || a.role }));
  return {
    id: s.id,
    date: s.sessionDate,
    startTime: istTime(s.startAt),
    endTime: istTime(s.endAt),
    status: STATUS_TO_UI[s.status] || s.status,
    statusCode: s.status,
    className: s.batch.name,
    batchId: s.batch.id,
    location: s.center.name,
    locationId: s.center.id,
    program: s.program.name,
    coaches,
    coachNames: coaches.map((c) => c.name).join(', '),
    holidayLabel: s.holiday ? `${HOLIDAY_LABEL[s.holiday.reason] || 'Holiday'}${s.holiday.note ? `: ${s.holiday.note}` : ''}` : '',
    cancelReason: s.cancelReason || '',
    compCreditGranted: s.compCreditGranted,
    isMoved: s.origin === 'RESCHEDULE',
    /** Only an upcoming, still scheduled session can be cancelled or moved (S-50, S-51). */
    canChange: s.status === 'SCHEDULED' && new Date(s.startAt) > now,
  };
}

/** Groups live assignments by the session they belong to. */
export function groupBySession(assignments) {
  const map = new Map();
  for (const a of assignments) map.set(a.session.id, [...(map.get(a.session.id) || []), a]);
  return map;
}

// ---- date helpers (calendar dates as yyyy-mm-dd strings, no timezone maths) ----
const pad = (n) => String(n).padStart(2, '0');
const fromParts = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
const toIso = (date) => date.toISOString().slice(0, 10);
const parse = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return fromParts(y, m, d);
};

export const addDaysIso = (iso, days) => toIso(new Date(parse(iso).getTime() + days * 86400000));
export const weekdayName = (iso) => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][parse(iso).getUTCDay()];
export const mondayOf = (iso) => {
  const day = parse(iso).getUTCDay();
  return addDaysIso(iso, day === 0 ? -6 : 1 - day);
};
export const monthBounds = (iso) => {
  const [y, m] = iso.split('-').map(Number);
  return { first: `${y}-${pad(m)}-01`, last: toIso(fromParts(y, m + 1, 0)) };
};
export function formatDay(iso) {
  return parse(iso).toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

/** The one window to load for a focus date: its whole month and its whole week (at most 43 days). */
export function windowFor(focusDate) {
  const { first, last } = monthBounds(focusDate);
  const monday = mondayOf(focusDate);
  const sunday = addDaysIso(monday, 6);
  return { from: monday < first ? monday : first, to: sunday > last ? sunday : last };
}

/** Month grid cells (Monday first): null padding, then each day. */
export function monthCells(focusDate) {
  const { first, last } = monthBounds(focusDate);
  const lead = (parse(first).getUTCDay() + 6) % 7;
  const cells = Array.from({ length: lead }, () => null);
  for (let iso = first; iso <= last; iso = addDaysIso(iso, 1)) cells.push({ iso, day: Number(iso.slice(8)) });
  return { cells, label: parse(first).toLocaleDateString('en-IN', { timeZone: 'UTC', month: 'long', year: 'numeric' }) };
}
