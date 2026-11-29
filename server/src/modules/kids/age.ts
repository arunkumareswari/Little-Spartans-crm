export const MAX_CHILD_AGE_YEARS = 15;

/** Whole months between a date of birth and a date (both "YYYY-MM-DD"). */
export function ageInMonths(dob: string, onDate: string): number {
  const [dy, dm, dd] = dob.split('-').map(Number) as [number, number, number];
  const [oy, om, od] = onDate.split('-').map(Number) as [number, number, number];
  return (oy - dy) * 12 + (om - dm) - (od < dd ? 1 : 0);
}

/** K-23: minAgeMonths <= age < maxAgeMonths. */
export function inAgeBand(ageMonths: number, band: { minAgeMonths: number; maxAgeMonths: number }): boolean {
  return ageMonths >= band.minAgeMonths && ageMonths < band.maxAgeMonths;
}

/** K-02: born before `today` and under 15 years old. */
export function validDob(dob: string, today: string): boolean {
  return dob < today && ageInMonths(dob, today) < MAX_CHILD_AGE_YEARS * 12;
}

/** "4 y 8 m", "11 m". */
export function formatAge(ageMonths: number): string {
  const years = Math.floor(ageMonths / 12);
  const months = ageMonths % 12;
  return years === 0 ? `${months} m` : months === 0 ? `${years} y` : `${years} y ${months} m`;
}
