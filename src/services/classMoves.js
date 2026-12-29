// One class of a kid at another location (Admin and Super Coach).
import { request } from './http';

/** Current and coming changes. */
export const listClassMoves = async () => (await request('GET', '/class-moves')).items;
/** Active plans of kids matching a name or ID. */
export const searchMovableKids = async (search) => (await request('GET', '/class-moves/kids?search=' + encodeURIComponent(search))).items;
/** { own: the kid's coming classes, other: the classes elsewhere the picked one can move to }. */
export const classMoveOptions = (enrolmentId, fromSessionId) => request('GET', `/class-moves/options?enrolmentId=${enrolmentId}${fromSessionId ? '&fromSessionId=' + fromSessionId : ''}`);
export const moveClass = (body) => request('POST', '/class-moves', body);
export const undoClassMove = (id) => request('POST', `/class-moves/${id}/cancel`);
