// Offers (festival and referral discounts). Contract: server offer.routes.ts
import { request } from './http';

export const listOffers = async (status) => (await request('GET', `/offers${status ? `?status=${status}` : ''}`)).items;
/** Per offer: enquiries while it ran and kids enrolled with it (paid with it); overall and per program. */
export const offerStats = async () => (await request('GET', '/offers/stats')).items;
export const createOffer = (body) => request('POST', '/offers', body);
/** Body: any offer fields; a change of the discount also sends { confirm: true, reason }. */
export const updateOffer = (id, body) => request('PATCH', `/offers/${id}`, body);
/** Stop an offer (no reason needed). */
export const archiveOffer = (id) => request('POST', `/offers/${id}/archive`, {});
export const activateOffer = (id) => request('POST', `/offers/${id}/activate`, {});
