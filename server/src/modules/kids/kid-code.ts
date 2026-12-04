import { todayIst } from '../../lib/time-ist.js';

/** K-01: "LS-2026-0001". The counter pads to 4 digits and simply grows after 9999. */
export function formatKidCode(year: number, sequence: number): string {
  return `LS-${year}-${String(sequence).padStart(4, '0')}`;
}

/** The IST year a kid is created in; also the name of the counter ("kid:2026"). */
export function kidYear(now: Date): number {
  return Number(todayIst(now).slice(0, 4));
}

export const kidSequenceName = (year: number): string => `kid:${year}`;
