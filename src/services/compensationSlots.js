// Make-up slots (Admin). Contract: server compensation-slot.routes.ts
import { idempotentPost, request } from './http';

export const listSlots = async () => (await request('GET', '/compensation-slots')).items;
/** Body: { centerId, programId, batchLabel, date, startTime, endTime, capacity } (times HH:MM) */
export const createSlot = idempotentPost('/compensation-slots'); // F-11
export const allocateSlot = (slotId, body) => request('POST', `/compensation-slots/${slotId}/allocate`, body);
export const cancelSlot = (slotId, body) => request('POST', `/compensation-slots/${slotId}/cancel`, body);
