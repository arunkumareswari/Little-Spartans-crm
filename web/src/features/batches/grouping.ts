import type { Batch } from './api';

export interface CentreGroup {
  centerId: string;
  centerName: string;
  batches: Batch[];
}

/** Groups batches by centre (alphabetical) and orders each centre's batches by start time then name. */
export function groupBatchesByCentre(batches: Batch[]): CentreGroup[] {
  const groups = new Map<string, CentreGroup>();
  for (const batch of batches) {
    const group = groups.get(batch.centerId) ?? { centerId: batch.centerId, centerName: batch.center.name, batches: [] };
    group.batches.push(batch);
    groups.set(batch.centerId, group);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, batches: [...g.batches].sort((a, b) => a.startTime.localeCompare(b.startTime) || a.name.localeCompare(b.name)) }))
    .sort((a, b) => a.centerName.localeCompare(b.centerName));
}
