import type { Permission, RoleName } from './permissions.js';

/** Who is making the request. Passed explicitly into services (no hidden globals). */
export interface ActorContext {
  userId: string;
  role: RoleName;
  ip?: string | undefined;
  requestId?: string | undefined;
}

/**
 * Conditions that restrict a signed-in session until resolved:
 * - MFA_SETUP_REQUIRED: admin/super coach must enrol an authenticator app first.
 * - TERMS_PENDING: the latest T&C / Do's & Don'ts must be accepted (BR-10).
 */
export type AccessGate = 'MFA_SETUP_REQUIRED' | 'TERMS_PENDING';

/** Authenticated request state attached by the auth plugin. */
export interface AuthContext extends ActorContext {
  sessionId: string;
  permissions: ReadonlySet<Permission>;
  gates: readonly AccessGate[];
}

/** Abstracted clock so time-based rules (lockout, ageing, 24h rules) are testable. */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };
