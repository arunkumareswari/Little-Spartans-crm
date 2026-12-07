// The coach dashboard's performance figures for the period chosen in its dropdown.
const pad = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m is 1-based

/** { from, to, quarter } for 'This Month' | 'Last Month' | 'This Quarter', never past today. */
export function perfRange(label, todayIso) {
  const y = Number(todayIso.slice(0, 4));
  const m = Number(todayIso.slice(5, 7));
  const quarterOf = (yy, mm) => `${yy}-Q${Math.floor((mm - 1) / 3) + 1}`;
  if (label === 'Last Month') {
    const py = m === 1 ? y - 1 : y;
    const pm = m === 1 ? 12 : m - 1;
    return { from: `${py}-${pad(pm)}-01`, to: `${py}-${pad(pm)}-${pad(lastDay(py, pm))}`, quarter: quarterOf(py, pm) };
  }
  if (label === 'This Quarter') {
    const qm = Math.floor((m - 1) / 3) * 3 + 1;
    return { from: `${y}-${pad(qm)}-01`, to: todayIso, quarter: quarterOf(y, m) };
  }
  return { from: `${y}-${pad(m)}-01`, to: todayIso, quarter: quarterOf(y, m) };
}

/**
 * Share of the coach's classes that are due (dated before today, or already marked completed) and were marked completed.
 * Cancelled, holiday and moved classes do not count. Null when nothing was due.
 */
export function sessionCompletionPct(assignments, todayIso) {
  const seen = new Set();
  const due = (assignments || [])
    .map((a) => a.session)
    .filter((s) => (seen.has(s.id) ? false : seen.add(s.id)))
    .filter((s) => s.status === 'COMPLETED' || (s.status === 'SCHEDULED' && s.sessionDate < todayIso));
  if (due.length === 0) return null;
  return Math.round((due.filter((s) => s.status === 'COMPLETED').length / due.length) * 100);
}

/** The average confirmed evaluation (1 to 5 stars) of the quarter as a percentage. */
export const athleteProgressPct = (performance) => (performance?.averageOverall == null ? null : Math.round((performance.averageOverall / 5) * 100));

/** Own attendance: classes due in the period (not upcoming) that were not missed. */
export function coachAttendancePct(registerRows) {
  const due = (registerRows || []).filter((r) => r.status !== 'UPCOMING');
  if (due.length === 0) return null;
  return Math.round((due.filter((r) => r.status !== 'MISSED').length / due.length) * 100);
}
