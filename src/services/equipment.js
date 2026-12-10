// Equipment: master list, stock per centre, requests. Contract: docs/design/modules/05_equipment.md
import { idempotentPost, request } from './http';

export const listEquipmentItems = async () => (await request('GET', '/equipment-items')).items;
/** Body: { name, category, unit? } (Admin) */
export const createEquipmentItem = (body) => request('POST', '/equipment-items', body);
export const updateEquipmentItem = (id, body) => request('PATCH', `/equipment-items/${id}`, body);

/** Counts per centre and item (a coach only gets the centres they work at). */
export const listEquipmentStock = async () => (await request('GET', '/equipment-stock')).items;
/** Body: { confirm: true, reason, qtyGood, qtyNeedsMaintenance, qtyDamaged, qtyMissing, verified? } (Admin, Super Coach) */
export const setEquipmentStock = (centerId, itemId, body) => request('PUT', `/centers/${centerId}/equipment/${itemId}`, body);

export const listEquipmentRequests = async () => (await request('GET', '/equipment-requests')).items;
/** Body: { centerId, itemId, type, qty, notes? } (coach) */
export const raiseEquipmentRequest = idempotentPost('/equipment-requests'); // F-11
/** Body: { decision: 'APPROVE' | 'REJECT', approvedQty?, note? } (Super Coach) */
export const reviewEquipmentRequest = (id, body) => request('POST', `/equipment-requests/${id}/review`, body);
export const fulfilEquipmentRequest = (id) => request('POST', `/equipment-requests/${id}/fulfil`);
export const cancelEquipmentRequest = (id) => request('POST', `/equipment-requests/${id}/cancel`);
/** Body: { confirm: true, reason } (Admin, Super Coach) */
export const removeEquipmentStock = (centerId, itemId, body) => request('DELETE', `/centers/${centerId}/equipment/${itemId}`, body);
export const listEquipmentHistory = async () => (await request('GET', '/equipment-stock/history')).items;
/** Coach: confirms the equipment of a centre they are assigned to was checked on site. Resolves { checked }. */
export const confirmEquipmentCheck = (centerId) => request('POST', `/centers/${centerId}/equipment/check`);
