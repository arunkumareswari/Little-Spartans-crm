import { createHmac, randomBytes, randomInt } from 'node:crypto';

/**
 * Keyed hash for one-time secrets. Using an HMAC with a server secret means a
 * database leak alone cannot be used to brute-force 6-digit codes offline.
 */
export class TokenHasher {
  constructor(private readonly secret: string) {
    if (secret.length < 32) throw new Error('AUTH_SECRET must be at least 32 characters');
  }

  hash(purpose: string, value: string): string {
    return createHmac('sha256', this.secret).update(`${purpose}:${value}`).digest('hex');
  }
}

/** 256-bit URL-safe random token for links and challenges. */
export function randomLinkToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Uniformly random 6-digit numeric code. */
export function randomNumericCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}
