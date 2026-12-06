/** Whole years from a date of birth ("2022-01-01"), what the coach registers show as AGE. */
export function ageInYears(dob, now = new Date()) {
  if (!dob) return undefined;
  const born = new Date(`${dob}T00:00:00`);
  let years = now.getFullYear() - born.getFullYear();
  if (now.getMonth() < born.getMonth() || (now.getMonth() === born.getMonth() && now.getDate() < born.getDate())) years -= 1;
  return Math.max(0, years);
}
