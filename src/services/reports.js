// Analytics, exports and academy settings. Contract: server/src/modules/reports, settings.routes.ts.
import { request } from './http';

export const analyticsSummary = () => request('GET', '/analytics/summary');
export const exportRows = async (entity, filter) => {
  const query = new URLSearchParams(Object.entries(filter).filter(([, value]) => value)).toString();
  return (await request('GET', `/exports/${entity}${query ? `?${query}` : ''}`)).items;
};
export const getAcademyProfile = async () => (await request('GET', '/settings/academy-profile')).profile;
export const saveAcademyProfile = (profile) => request('PUT', '/settings/academy-profile', profile);
export const getBrandPalette = async () => (await request('GET', '/settings/brand-palette')).colors;
export const saveBrandPalette = (colors, note) => request('PUT', '/settings/brand-palette', { colors, note: note || undefined });
