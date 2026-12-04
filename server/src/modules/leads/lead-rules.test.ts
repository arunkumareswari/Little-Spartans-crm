import { describe, expect, it } from 'vitest';
import { canMoveManually, daysSinceResponse, isDueToBeLost, isOpenStage, isReopen, isStale, lostCutoff, staleCutoff } from './lead-rules.js';

const now = new Date('2026-11-29T10:00:00Z');
const daysAgo = (n: number) => new Date(now.getTime() - n * 24 * 60 * 60 * 1000);

describe('L-05 stale after 14 days without a response', () => {
  it('is not stale at 13 days, stale at 14', () => {
    expect(isStale({ stage: 'DEMO_ATTENDED', lastResponseAt: daysAgo(13) }, now)).toBe(false);
    expect(isStale({ stage: 'DEMO_ATTENDED', lastResponseAt: daysAgo(14) }, now)).toBe(true);
  });
  it('only open stages can be stale', () => {
    for (const stage of ['LOST', 'CLOSED', 'CONVERTED'] as const) {
      expect(isStale({ stage, lastResponseAt: daysAgo(40) }, now)).toBe(false);
    }
    expect(isOpenStage('NEW')).toBe(true);
  });
  it('staleCutoff is exactly 14 days back', () => {
    expect(staleCutoff(now).getTime()).toBe(daysAgo(14).getTime());
  });
});

describe('L-06 lost after 30 days without a response', () => {
  it('is due at 30 days, not at 29', () => {
    expect(isDueToBeLost({ stage: 'NEW', lastResponseAt: daysAgo(29) }, now)).toBe(false);
    expect(isDueToBeLost({ stage: 'DEMO_NO_SHOW', lastResponseAt: daysAgo(30) }, now)).toBe(true);
  });
  it('closed, lost and converted leads are never due', () => {
    expect(isDueToBeLost({ stage: 'CLOSED', lastResponseAt: daysAgo(90) }, now)).toBe(false);
  });
  it('lostCutoff is exactly 30 days back', () => {
    expect(lostCutoff(now).getTime()).toBe(daysAgo(30).getTime());
  });
});

describe('daysSinceResponse', () => {
  it('counts whole days and never goes negative', () => {
    expect(daysSinceResponse(daysAgo(2.9), now)).toBe(2);
    expect(daysSinceResponse(new Date(now.getTime() + 5000), now)).toBe(0);
  });
});

describe('L-08 manual stage moves', () => {
  it('closes or loses only open leads', () => {
    expect(canMoveManually('NEW', 'CLOSED')).toBe(true);
    expect(canMoveManually('DEMO_ATTENDED', 'LOST')).toBe(true);
    expect(canMoveManually('LOST', 'CLOSED')).toBe(false);
    expect(canMoveManually('CONVERTED', 'LOST')).toBe(false);
  });
  it('reopens a closed or lost lead to CONTACTED but never a converted one', () => {
    expect(canMoveManually('CLOSED', 'CONTACTED')).toBe(true);
    expect(canMoveManually('LOST', 'CONTACTED')).toBe(true);
    expect(canMoveManually('CONVERTED', 'CONTACTED')).toBe(false);
    expect(isReopen('LOST', 'CONTACTED')).toBe(true);
    expect(isReopen('NEW', 'CONTACTED')).toBe(false);
  });
});
