import { todayLocalIso } from '../scheduling/batchAdapter';
import { addDaysIso } from '../scheduling/sessionAdapter';

/** The export form's date choices as API filters. "This year" is the calendar year. */
export function dateRange(choice) {
  const today = todayLocalIso();
  if (choice === 'this_month') return { from: `${today.slice(0, 7)}-01`, to: today };
  if (choice === 'last_90') return { from: addDaysIso(today, -90), to: today };
  if (choice === 'this_year') return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
  return {};
}

/**
 * R2-03: a text cell that starts with = + - @, a tab or a carriage return is opened by Excel and
 * Sheets as a formula, so a name typed into the public enquiry form could run as one. Such text gets
 * a leading ' (shown as text, not run). Real numbers are left alone, so -5 stays a number.
 */
const FORMULA_START = /^[=+\-@\t\r]/;

/** One CSV cell: neutralised against formulas, quoted, inner quotes doubled. */
export function csvCell(value) {
  const text = String(value ?? '');
  const safe = typeof value === 'string' && FORMULA_START.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** One CSV line. Every CSV export in the app builds its lines with this. */
export const csvLine = (values) => values.map(csvCell).join(',');

export function downloadFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
