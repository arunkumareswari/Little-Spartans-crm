/** Quarters are labelled "2026-Q4" and follow the calendar year (Q1 = Jan to Mar). */
export const PERIOD_PATTERN = /^\d{4}-Q[1-4]$/;

/** First and last day of the quarter, as "YYYY-MM-DD". */
export function quarterRange(period: string): { start: string; end: string } {
  const match = /^(\d{4})-Q([1-4])$/.exec(period);
  if (!match) throw new Error(`Invalid quarter "${period}", expected such as 2026-Q4`);
  const year = Number(match[1]);
  const firstMonth = (Number(match[2]) - 1) * 3 + 1;
  const last = new Date(Date.UTC(year, firstMonth + 2, 0)); // day 0 of the next month = last day of this one
  return { start: `${year}-${String(firstMonth).padStart(2, '0')}-01`, end: last.toISOString().slice(0, 10) };
}

/** The quarter a calendar date ("YYYY-MM-DD") falls in. */
export function periodOf(iso: string): string {
  const month = Number(iso.slice(5, 7));
  return `${iso.slice(0, 4)}-Q${Math.floor((month - 1) / 3) + 1}`;
}
