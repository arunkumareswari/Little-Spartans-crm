import type { Clock } from '../../core/context.js';
import type { DbClient } from '../../lib/prisma.js';

/** F-10: sign-in sessions and one-time tokens are kept this long after they stopped working, then deleted. */
export const AUTH_RETENTION_DAYS = 30;

export interface AuthCleanupRepository {
  /** Deletes sessions that expired or were revoked before `cutoff`. Returns how many. */
  deleteSessionsEndedBefore(cutoff: Date): Promise<number>;
  /** Deletes invite, reset and OTP tokens that expired or were used before `cutoff`. Returns how many. */
  deleteTokensEndedBefore(cutoff: Date): Promise<number>;
}

export class PrismaAuthCleanupRepository implements AuthCleanupRepository {
  constructor(private readonly db: DbClient) {}

  async deleteSessionsEndedBefore(cutoff: Date): Promise<number> {
    const { count } = await this.db.authSession.deleteMany({
      where: { OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }] },
    });
    return count;
  }

  async deleteTokensEndedBefore(cutoff: Date): Promise<number> {
    const { count } = await this.db.authToken.deleteMany({
      where: { OR: [{ expiresAt: { lt: cutoff } }, { consumedAt: { lt: cutoff } }] },
    });
    return count;
  }
}

/** The instant before which an ended session or token is old enough to delete. */
export function authRetentionCutoff(now: Date, days: number = AUTH_RETENTION_DAYS): Date {
  return new Date(now.getTime() - days * 86_400_000);
}

/**
 * Daily job step: removes sessions and tokens that ended more than 30 days ago. A row that is still
 * usable (not expired, not revoked or used) is never touched, whatever its age. Safe to run any number of times.
 */
export async function purgeEndedAuthRows(repo: AuthCleanupRepository, clock: Clock): Promise<{ sessions: number; tokens: number }> {
  const cutoff = authRetentionCutoff(clock.now());
  const sessions = await repo.deleteSessionsEndedBefore(cutoff);
  const tokens = await repo.deleteTokensEndedBefore(cutoff);
  return { sessions, tokens };
}
