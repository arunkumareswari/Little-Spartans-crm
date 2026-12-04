/** Pure rules of the coach module (docs/design/modules/04_coaches.md). No I/O, so they are unit tested. */

export const MIN_COACH_AGE_YEARS = 16;
export const MAX_SKILLS = 20;

/** C-05: born in the past and at least 16 on `today`. */
export function validCoachDob(dob: string, today: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || dob >= today) return false;
  const [by, bm, bd] = dob.split('-').map(Number) as [number, number, number];
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number];
  let years = ty - by;
  if (tm < bm || (tm === bm && td < bd)) years -= 1;
  return years >= MIN_COACH_AGE_YEARS;
}

/** C-05: trims, drops blanks and duplicates (case-insensitive), at most MAX_SKILLS. */
export function cleanSkills(skills: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of skills) {
    const skill = raw.trim().replace(/\s+/g, ' ');
    if (!skill || seen.has(skill.toLowerCase())) continue;
    seen.add(skill.toLowerCase());
    out.push(skill);
  }
  return out.slice(0, MAX_SKILLS);
}

// ─── KYC formats (C-09) ───────────────────────────────────────────

const digitsOnly = (v: string) => v.replace(/[\s-]/g, '');

export const normaliseAadhaar = (v: string): string => digitsOnly(v);
export const normalisePan = (v: string): string => v.replace(/\s/g, '').toUpperCase();
export const normaliseIfsc = (v: string): string => v.replace(/\s/g, '').toUpperCase();
export const normaliseAccount = (v: string): string => digitsOnly(v);

export const validAadhaar = (v: string): boolean => /^[2-9]\d{11}$/.test(v);
export const validPan = (v: string): boolean => /^[A-Z]{5}\d{4}[A-Z]$/.test(v);
export const validIfsc = (v: string): boolean => /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v);
export const validAccount = (v: string): boolean => /^\d{9,18}$/.test(v);

/** C-10: everything but the last four characters hidden, "XXXXXXXX1234". */
export function maskTail(value: string, keep = 4): string {
  if (value.length <= keep) return 'X'.repeat(value.length);
  return 'X'.repeat(value.length - keep) + value.slice(-keep);
}

export interface KycInput {
  aadhaar?: string | null | undefined;
  pan?: string | null | undefined;
  bankAccount?: string | null | undefined;
  ifsc?: string | null | undefined;
  bankName?: string | null | undefined;
  branch?: string | null | undefined;
  accountHolder?: string | null | undefined;
}

/** Cleans the values that were sent (null or blank clears a field) and lists every format problem by field. */
export function normaliseKyc(input: KycInput): { values: KycInput; problems: { path: string; message: string }[] } {
  const values: KycInput = {};
  const problems: { path: string; message: string }[] = [];
  const text = (v: string | null | undefined): string | null | undefined => (v === undefined ? undefined : v === null || v.trim() === '' ? null : v.trim());

  const check = (key: 'aadhaar' | 'pan' | 'bankAccount' | 'ifsc', norm: (v: string) => string, valid: (v: string) => boolean, message: string) => {
    const raw = text(input[key]);
    if (raw === undefined) return;
    if (raw === null) {
      values[key] = null;
      return;
    }
    const cleaned = norm(raw);
    if (!valid(cleaned)) problems.push({ path: key, message });
    else values[key] = cleaned;
  };
  check('aadhaar', normaliseAadhaar, validAadhaar, 'Aadhaar is 12 digits');
  check('pan', normalisePan, validPan, 'PAN looks like ABCDE1234F');
  check('bankAccount', normaliseAccount, validAccount, 'Account number is 9 to 18 digits');
  check('ifsc', normaliseIfsc, validIfsc, 'IFSC looks like HDFC0001234');
  for (const key of ['bankName', 'branch', 'accountHolder'] as const) {
    const v = text(input[key]);
    if (v === undefined) continue;
    if (v !== null && v.length > 100) problems.push({ path: key, message: 'Keep it under 100 characters' });
    else values[key] = v;
  }
  return { values, problems };
}
