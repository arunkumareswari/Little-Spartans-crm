import { todayIst } from '../../lib/time-ist.js';

/** K-01: "LS-KID-26001" (brand, KID, two-digit join year glued to the yearly counter). The counter pads to 3 digits and simply grows after 999. */
export function formatKidCode(year: number, sequence: number): string {
  return `LS-KID-${String(year % 100).padStart(2, '0')}${String(sequence).padStart(3, '0')}`;
}

/** The IST year a kid is created in; also the name of the counter ("kid:2026"). */
export function kidYear(now: Date): number {
  return Number(todayIst(now).slice(0, 4));
}

export const kidSequenceName = (year: number): string => `kid:${year}`;
