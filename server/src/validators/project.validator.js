import { z } from 'zod';
import { ProjectStatus } from '@prisma/client';
import { isoDateSchema } from './date.schema.js';

const PROJECT_STATUSES = Object.values(ProjectStatus);
const SORT_FIELDS = ['createdAt', 'name', 'status', 'endDate'];
const SORT_ORDERS = ['asc', 'desc'];

// Shared field schemas.
const projectNameSchema = z
  .string({ error: 'Project name is required' })
  .trim()
  .min(2, 'Project name must be at least 2 characters')
  .max(150, 'Project name must be at most 150 characters');

const projectDescriptionSchema = z
  .string({ error: 'Description must be text' })
  .trim()
  .max(2000, 'Description must be at most 2000 characters')
  .nullable();

const projectStatusSchema = z.enum(PROJECT_STATUSES, {
  error: `Status must be one of: ${PROJECT_STATUSES.join(', ')}`,
});

const managerIdSchema = z.uuid('Manager ID must be a valid UUID');

// Shared date field, defined in date.schema.js.
const projectDateSchema = isoDateSchema;

// Shared cross-field check: endDate cannot be earlier than startDate.
// For updates, values that are not in the request are taken from `existing`.
function checkDateRange(data, ctx, existing = {}) {
  const startDate = data.startDate !== undefined ? data.startDate : (existing.startDate ?? null);
  const endDate = data.endDate !== undefined ? data.endDate : (existing.endDate ?? null);

  if (startDate && endDate && endDate.getTime() < startDate.getTime()) {
    ctx.addIssue({
      code: 'custom',
      path: ['endDate'],
      message: 'End date cannot be earlier than start date',
    });
  }
}

/**
 * POST /api/projects body.
 * Strict: unknown fields are rejected, so callers cannot send extra fields
 * such as createdAt or ownerId.
 */
export const createProjectSchema = z
  .strictObject({
    name: projectNameSchema,
    description: projectDescriptionSchema.optional(),
    status: projectStatusSchema.default(ProjectStatus.PLANNING),
    startDate: projectDateSchema,
    endDate: projectDateSchema,
    managerId: managerIdSchema.optional(),
  })
  .superRefine((data, ctx) => checkDateRange(data, ctx));

/**
 * PATCH /api/projects/:id body.
 * Every field is optional, but the body must contain at least one field.
 * Unknown fields are rejected.
 */
export const updateProjectSchema = z
  .strictObject({
    name: projectNameSchema.optional(),
    description: projectDescriptionSchema.optional(),
    status: projectStatusSchema.optional(),
    startDate: projectDateSchema,
    endDate: projectDateSchema,
    managerId: managerIdSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (Object.keys(data).length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: [],
        message: 'Provide at least one field to update',
      });
      return;
    }

    checkDateRange(data, ctx);
  });

/** GET /api/projects query. Unknown query parameters are rejected. */
export const listProjectsQuerySchema = z.strictObject({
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
  search: z
    .string({ error: 'Search must be text' })
    .trim()
    .max(150, 'Search must be at most 150 characters')
    .optional(),
  status: projectStatusSchema.optional(),
  sortBy: z
    .enum(SORT_FIELDS, { error: `Sort by must be one of: ${SORT_FIELDS.join(', ')}` })
    .default('createdAt'),
  sortOrder: z
    .enum(SORT_ORDERS, { error: 'Sort order must be asc or desc' })
    .default('desc'),
});

/** Routes that use :id for a project. */
export const projectIdParamSchema = z.object({
  id: z.uuid('Invalid project ID'),
});

/** DELETE /api/projects/:id/members/:userId params. */
export const projectMemberParamsSchema = z.object({
  id: z.uuid('Invalid project ID'),
  userId: z.uuid('Invalid user ID'),
});

/** POST /api/projects/:id/members body. Strict: only userId is allowed. */
export const addProjectMemberSchema = z.strictObject({
  userId: z.uuid('Invalid user ID'),
});
