import argon2 from 'argon2';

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
