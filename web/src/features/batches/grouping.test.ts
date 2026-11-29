import { describe, expect, it } from 'vitest';
import type { Batch } from './api';
import { groupBatchesByCentre } from './grouping';

const batch = (over: Partial<Batch> & { id: string }): Batch => ({
  programId: 'p', centerId: 'c1', name: 'B', daysOfWeek: [2], startTime: '16:00', endTime: '17:00', capacity: 10, validFrom: '2026-12-01', validTo: null,
  status: 'ACTIVE', center: { id: 'c1', name: 'KK Nagar' }, program: { id: 'p', name: 'Movers', minAgeMonths: 30, maxAgeMonths: 42 }, upcomingSessions: 0, ...over,
});

describe('groupBatchesByCentre', () => {
  it('groups by centre (alphabetical) and sorts batches by start time then name', () => {
    const groups = groupBatchesByCentre([
      batch({ id: '1', name: 'Evening', startTime: '17:00' }),
      batch({ id: '2', centerId: 'c0', center: { id: 'c0', name: 'Anna Nagar' } }),
      batch({ id: '3', name: 'Morning', startTime: '09:00' }),
      batch({ id: '4', name: 'Another 4pm', startTime: '16:00' }),
    ]);
    expect(groups.map((g) => g.centerName)).toEqual(['Anna Nagar', 'KK Nagar']);
    expect(groups[1]!.batches.map((b) => b.id)).toEqual(['3', '4', '1']);
  });

  it('returns an empty list for no batches', () => {
    expect(groupBatchesByCentre([])).toEqual([]);
  });
});
