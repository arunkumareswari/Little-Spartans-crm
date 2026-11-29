import argon2 from 'argon2';
import { ValidationError } from '../core/errors.js';

/** Abstraction so services don't depend on a concrete hashing library (DIP). */
export interface PasswordHasher {
  hash(plain: string): Promise<string>;
  verify(hash: string, plain: string): Promise<boolean>;
}

export class Argon2PasswordHasher implements PasswordHasher {
  // OWASP-recommended argon2id baseline.
  private readonly options = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };

  hash(plain: string): Promise<string> {
    return argon2.hash(plain, this.options);
  }

  async verify(hash: string, plain: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plain);
    } catch {
      return false;
    }
  }
}

export const PASSWORD_POLICY = {
  /** Staff default (and what the seed script requires). Parents get a shorter minimum, see PASSWORD_MIN_LENGTH_DEFAULTS. */
  minLength: 12,
  maxLength: 128,
} as const;

export const PASSWORD_MIN_LENGTH_DEFAULTS = { parent: 8, staff: 12 } as const;

/** The passwords people actually pick first. Short passwords are only safe if these are refused. */
const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password12', 'password123', 'passw0rd', 'qwerty123', 'qwertyui', 'qwertyuiop', 'asdfghjk', 'asdfghjkl',
  'iloveyou', 'welcome1', 'welcome123', 'admin123', 'letmein1', 'abc12345', 'abcd1234', 'abcdefgh', 'changeme', 'monkey123',
  'football', 'cricket1', 'chennai1', 'chennai123', 'india123', 'india@123', 'sachin10', 'dhoni007', 'krishna1', 'ganesh123',
  'spartans', 'spartans1', 'spartans123', 'littlespartans', 'kids1234', 'school123', 'test1234', 'testing123', 'user1234', 'pass1234',
]);

function isTooEasy(password: string): boolean {
  const p = password.toLowerCase();
  if (COMMON_PASSWORDS.has(p)) return true;
  if (/^(.)\1+$/.test(p)) return true; // aaaaaaaa
  if (/^\d+$/.test(p) && (p === '0123456789'.slice(0, p.length) || p === '1234567890'.slice(0, p.length) || '9876543210'.includes(p))) return true; // 12345678
  return new Set(p).size < 4; // 12121212, abababab
}

export interface PasswordRules {
  minLength: number;
}

/** Throws a field-level ValidationError when a new password breaks the policy. */
export function assertPasswordPolicy(password: string, email?: string | null, rules: PasswordRules = { minLength: PASSWORD_POLICY.minLength }): void {
  const problems: { path: string; message: string }[] = [];
  if (password.length < rules.minLength) {
    problems.push({ path: 'password', message: `Use at least ${rules.minLength} characters` });
  } else if (password.length > PASSWORD_POLICY.maxLength) {
    problems.push({ path: 'password', message: `Use at most ${PASSWORD_POLICY.maxLength} characters` });
  } else if (email && password.toLowerCase().includes(email.split('@')[0]!.toLowerCase())) {
    problems.push({ path: 'password', message: 'Do not use your email name in the password' });
  } else if (isTooEasy(password)) {
    problems.push({ path: 'password', message: 'This password is too easy to guess. Try a longer one, or a few random words.' });
  }
  if (problems.length > 0) throw new ValidationError('Choose a stronger password', problems);
}
