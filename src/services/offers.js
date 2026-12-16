// Offers (festival and referral discounts). Contract: server offer.routes.ts
import { request } from './http';

export const listOffers = async (status) => (await request('GET', `/offers${status ? `?status=${status}` : ''}`)).items;
export const createOffer = (body) => request('POST', '/offers', body);
/** Body: any offer fields; a change of the discount also sends { confirm: true, reason }. */
export const updateOffer = (id, body) => request('PATCH', `/offers/${id}`, body);
export const archiveOffer = (id, reason) => request('POST', `/offers/${id}/archive`, { confirm: true, reason });
export const activateOffer = (id, reason) => request('POST', `/offers/${id}/activate`, { confirm: true, reason });
