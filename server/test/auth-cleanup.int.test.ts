// F-10: the nightly cleanup deletes only sessions and tokens that ended more than 30 days ago.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaAuthCleanupRepository, purgeEndedAuthRows } from '../src/modules/identity/auth-cleanup.js';
import { createTestContext, createUser, resetDatabase, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => { ctx = await createTestContext(); });
afterAll(async () => { await ctx.app.close(); await ctx.prisma.$disconnect(); });
beforeEach(async () => { await resetDatabase(ctx.prisma); });

const NOW = new Date('2026-12-09T00:30:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000);
const daysAhead = (d: number) => new Date(NOW.getTime() + d * 86_400_000);

describe('F-10 purge of ended sessions and tokens', () => {
  it('deletes rows that ended over 30 days ago and keeps recent and active ones', async () => {
    const user = await createUser(ctx.prisma, 'ADMIN');
    const session = (tag: string, expiresAt: Date, revokedAt: Date | null = null) =>
      ctx.prisma.authSession.create({ data: { userId: user.id, tokenHash: `s-${tag}`, activeRole: 'ADMIN', expiresAt, revokedAt, createdAt: daysAgo(60) } });
    const token = (tag: string, expiresAt: Date, consumedAt: Date | null = null) =>
      ctx.prisma.authToken.create({ data: { userId: user.id, purpose: 'PASSWORD_RESET', tokenHash: `t-${tag}`, expiresAt, consumedAt, createdAt: daysAgo(60) } });

    // Old enough to delete.
    await session('expired-45d', daysAgo(45));
    await session('revoked-31d', daysAhead(5), daysAgo(31));
    await token('expired-40d', daysAgo(40));
    await token('used-31d', daysAhead(1), daysAgo(31));
    // Kept: ended, but within 30 days.
    await session('expired-29d', daysAgo(29));
    await session('revoked-1d', daysAhead(1), daysAgo(1));
    await token('expired-10d', daysAgo(10));
    await token('used-29d', daysAhead(1), daysAgo(29));
    // Kept: still active, even though created 60 days ago.
    await session('active', daysAhead(1));
    await token('active', daysAhead(1));

    const result = await purgeEndedAuthRows(new PrismaAuthCleanupRepository(ctx.prisma), { now: () => NOW });

    expect(result).toEqual({ sessions: 2, tokens: 2 });
    const sessions = (await ctx.prisma.authSession.findMany({ select: { tokenHash: true } })).map((s) => s.tokenHash).sort();
    const tokens = (await ctx.prisma.authToken.findMany({ select: { tokenHash: true } })).map((t) => t.tokenHash).sort();
    expect(sessions).toEqual(['s-active', 's-expired-29d', 's-revoked-1d']);
    expect(tokens).toEqual(['t-active', 't-expired-10d', 't-used-29d']);

    // Running again changes nothing.
    await expect(purgeEndedAuthRows(new PrismaAuthCleanupRepository(ctx.prisma), { now: () => NOW })).resolves.toEqual({ sessions: 0, tokens: 0 });
  });
});
