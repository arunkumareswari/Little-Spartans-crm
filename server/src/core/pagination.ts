import { z } from 'zod';

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export function pageSchema<T extends z.ZodTypeAny>(item: T) {
  return z.object({
    items: z.array(item),
    total: z.number().int(),
    page: z.number().int(),
    limit: z.number().int(),
  });
}

/**
 * Body required for sensitive mutations (marked ✎ in the LLD): the client must
 * show a confirmation dialog and send an explicit reason, which is audited.
 */
export const confirmedChangeSchema = z.object({
  confirm: z.literal(true, { errorMap: () => ({ message: 'Confirmation is required' }) }),
  reason: z.string().trim().min(3, 'Please give a reason').max(500),
});
export type ConfirmedChange = z.infer<typeof confirmedChangeSchema>;
