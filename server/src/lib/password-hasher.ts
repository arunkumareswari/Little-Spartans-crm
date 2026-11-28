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
  minLength: 12,
  maxLength: 128,
} as const;

/** Throws a field-level ValidationError when a new password breaks the policy. */
export function assertPasswordPolicy(password: string, email?: string | null): void {
  const problems: { path: string; message: string }[] = [];
  if (password.length < PASSWORD_POLICY.minLength) {
    problems.push({ path: 'password', message: `Use at least ${PASSWORD_POLICY.minLength} characters` });
  } else if (password.length > PASSWORD_POLICY.maxLength) {
    problems.push({ path: 'password', message: `Use at most ${PASSWORD_POLICY.maxLength} characters` });
  } else if (email && password.toLowerCase().includes(email.split('@')[0]!.toLowerCase())) {
    problems.push({ path: 'password', message: 'Do not use your email name in the password' });
  }
  if (problems.length > 0) throw new ValidationError('Choose a stronger password', problems);
}
