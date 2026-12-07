// The signed-in parent's own children. Contract: docs/design/modules/08_child_progress.md (slice 4)
import { request } from './http';

export const listMyChildren = async () => (await request('GET', '/family/children')).items;
