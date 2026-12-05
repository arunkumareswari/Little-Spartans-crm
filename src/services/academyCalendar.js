// Holidays and the academic year. Contract: server holiday.routes.ts and settings.routes.ts
import { request } from './http';

export const listHolidays = async () => (await request('GET', '/holidays?from=2020-01-01&to=2100-12-31')).items;
/** Body: { scope, dateFrom, dateTo, reason, note, category, dryRun? } */
export const declareHoliday = (body) => request('POST', '/holidays', body);
/** Body: { confirm: true, reason } */
export const removeHoliday = (id, body) => request('DELETE', `/holidays/${id}`, body);
export const getAcademicYear = () => request('GET', '/settings/academic-year');
export const saveAcademicYear = (academicYear) => request('PUT', '/settings/academic-year', { academicYear });
export const recentActivity = async () => (await request('GET', '/settings/recent-activity')).items;
