import { z } from 'zod';

/** GET /api/users/:id params. */
export const userIdParamSchema = z.object({
  id: z.uuid('Invalid user ID'),
});

/** GET /api/users query. */
export const listUsersQuerySchema = z.object({
  page: z.coerce
    .number({ error: 'Page must be a number' })
    .int('Page must be a whole number')
    .min(1, 'Page must be at least 1')
    .default(1),
  limit: z.coerce
    .number({ error: 'Limit must be a number' })
    .int('Limit must be a whole number')
    .min(1, 'Limit must be at least 1')
    .max(100, 'Limit must be at most 100')
    .default(20),
});
