import type { Permission, RoleName } from './permissions.js';

/** Who is making the request. Passed explicitly into services (no hidden globals). */
export interface ActorContext {
  userId: string;
  role: RoleName;
  ip?: string | undefined;
  requestId?: string | undefined;
}

/** Authenticated request state attached by the auth plugin. */
export interface AuthContext extends ActorContext {
  sessionId: string;
  permissions: ReadonlySet<Permission>;
}

/** Abstracted clock so time-based rules (lockout, ageing, 24h rules) are testable. */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };
