import { describe, expect, it, vi } from 'vitest';
import { authRetentionCutoff, purgeEndedAuthRows } from './auth-cleanup.js';

describe('F-10 auth cleanup', () => {
  it('uses a cutoff exactly 30 days before now', () => {
    const now = new Date('2026-12-09T00:30:00Z');
    expect(authRetentionCutoff(now).toISOString()).toBe('2026-11-09T00:30:00.000Z');
  });

  it('deletes sessions and tokens with that cutoff and reports the counts', async () => {
    const now = new Date('2026-12-09T00:30:00Z');
    const repo = { deleteSessionsEndedBefore: vi.fn().mockResolvedValue(3), deleteTokensEndedBefore: vi.fn().mockResolvedValue(2) };
    await expect(purgeEndedAuthRows(repo, { now: () => now })).resolves.toEqual({ sessions: 3, tokens: 2 });
    expect(repo.deleteSessionsEndedBefore).toHaveBeenCalledWith(authRetentionCutoff(now));
    expect(repo.deleteTokensEndedBefore).toHaveBeenCalledWith(authRetentionCutoff(now));
  });
});
