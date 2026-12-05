// Training batches. Contract: LLD 2.5 and docs/design/modules/01_batches_sessions.md
import { request } from './http';

const PAGE_SIZE = 100;

/** Active batches only: used to pick the batch when a lead is enrolled. */
export const listActiveBatches = async () => (await request('GET', '/batches?status=ACTIVE&limit=100')).items;

/** Every batch that is not closed (the list pages are followed until the total is reached). */
export async function listAllBatches() {
  const items = [];
  for (let page = 1; ; page += 1) {
    const res = await request('GET', `/batches?page=${page}&limit=${PAGE_SIZE}`);
    items.push(...res.items);
    if (items.length >= res.total || res.items.length === 0) return items;
  }
}

/** Body: { programId, centerId, name?, daysOfWeek, startTime, endTime, capacity, validFrom, validTo? } -> { batch, generatedSessions } */
export const createBatch = (body) => request('POST', '/batches', body);
/** Body: any of the create fields + { confirm: true, reason } -> { batch, removedSessions, addedSessions } */
export const updateBatch = (id, body) => request('PATCH', `/batches/${id}`, body);
/** Body: { confirm: true, reason } */
export const closeBatch = (id, body) => request('POST', `/batches/${id}/close`, body);
/** Kids holding a seat now or later. */
export const getBatchRoster = async (id) => (await request('GET', `/batches/${id}/roster`)).items;

/** Kids waiting for a seat. */
export const getBatchWaitlist = async (id) => (await request('GET', `/batches/${id}/waitlist`)).items;
export const addToWaitlist = (id, childId) => request('POST', `/batches/${id}/waitlist`, { childId });
export const removeFromWaitlist = (id, childId) => request('DELETE', `/batches/${id}/waitlist/${childId}`);
