import type { FastifyInstance } from 'fastify';
import { ValidationError } from '../core/errors.js';

/**
 * Most list items one request body may hold, all lists together. Schema validation checks every item and reports
 * every bad one, even past a list's own `.max()` (GHSA-mrhx-c7xc-m3w5): without this, one 1 MB body of junk items
 * took about 1.6 GB of memory. The largest real body (a legal document) holds under 3,000.
 */
export const MAX_BODY_ITEMS = 5000;

function tooManyItems(body: unknown): boolean {
  let items = 0;
  const open: unknown[] = [body];
  while (open.length > 0) {
    const value = open.pop();
    if (value === null || typeof value !== 'object' || Buffer.isBuffer(value)) continue;
    if (Array.isArray(value)) {
      items += value.length;
      if (items > MAX_BODY_ITEMS) return true;
    }
    for (const child of Object.values(value)) open.push(child);
  }
  return false;
}

/** Runs before schema validation (which itself runs before the permission check). */
export function registerBodyItemsLimit(app: FastifyInstance): void {
  app.addHook('preValidation', async (request) => {
    if (tooManyItems(request.body)) throw new ValidationError('The request holds too many items.');
  });
}
