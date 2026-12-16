// Membership plans (the rate card). Contract: server plan.routes.ts
import { request } from './http';

export const listPlans = async (status) => (await request('GET', `/membership-plans${status ? `?status=${status}` : ''}`)).items;
export const createPlan = (body) => request('POST', '/membership-plans', body);
/** Body: any plan fields; a change of price, fee or duration also sends { confirm: true, reason }. */
export const updatePlan = (id, body) => request('PATCH', `/membership-plans/${id}`, body);
export const archivePlan = (id, reason) => request('POST', `/membership-plans/${id}/archive`, { confirm: true, reason });
export const activatePlan = (id, reason) => request('POST', `/membership-plans/${id}/activate`, { confirm: true, reason });
