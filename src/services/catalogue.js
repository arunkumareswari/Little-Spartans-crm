// Centres and programs (master data) for drop-downs. Contract: LLD 2.5. Readable by any signed-in user.
import { request } from './http';

export const listCenters = async () => (await request('GET', '/centers?status=ACTIVE&limit=100')).items;
export const listPrograms = async () => (await request('GET', '/programs?status=ACTIVE&limit=100')).items;
