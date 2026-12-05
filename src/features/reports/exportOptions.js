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

export const csvLine = (values) => values.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',');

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
