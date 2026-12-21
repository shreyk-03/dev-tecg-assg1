import { z } from 'zod';
import { TaskPriority, TaskStatus } from '@prisma/client';
import { isoDateSchema } from './date.schema.js';

const TASK_STATUSES = Object.values(TaskStatus);
const TASK_PRIORITIES = Object.values(TaskPriority);
const SORT_FIELDS = ['createdAt', 'title', 'dueDate', 'priority', 'status'];
const SORT_ORDERS = ['asc', 'desc'];

// Shared field schemas.
const taskTitleSchema = z
  .string({ error: 'Task title is required' })
  .trim()
  .min(1, 'Task title is required')
  .max(200, 'Task title must be at most 200 characters');

const taskDescriptionSchema = z
  .string({ error: 'Description must be text' })
  .trim()
  .max(2000, 'Description must be at most 2000 characters')
  .nullable();

const taskStatusSchema = z.enum(TASK_STATUSES, {
  error: `Status must be one of: ${TASK_STATUSES.join(', ')}`,
});

const taskPrioritySchema = z.enum(TASK_PRIORITIES, {
  error: `Priority must be one of: ${TASK_PRIORITIES.join(', ')}`,
});

const assignedToIdSchema = z
  .uuid('Assigned user ID must be a valid UUID')
  .nullable()
  .optional();

/**
 * POST /api/projects/:projectId/tasks body.
 * The project comes from the URL, so projectId is not part of the body.
 * Strict: unknown fields are rejected.
 */
export const createTaskSchema = z.strictObject({
  title: taskTitleSchema,
  description: taskDescriptionSchema.optional(),
  status: taskStatusSchema.default(TaskStatus.TODO),
  priority: taskPrioritySchema.default(TaskPriority.MEDIUM),
  assignedToId: assignedToIdSchema,
  dueDate: isoDateSchema,
});

/**
 * PATCH /api/tasks/:id body.
 * Every field is optional, but the body must contain at least one field.
 * Unknown fields are rejected.
 */
export const updateTaskSchema = z
  .strictObject({
    title: taskTitleSchema.optional(),
    description: taskDescriptionSchema.optional(),
    status: taskStatusSchema.optional(),
    priority: taskPrioritySchema.optional(),
    assignedToId: assignedToIdSchema,
    dueDate: isoDateSchema,
    projectId: z.uuid('Project ID must be a valid UUID').optional(),
  })
  .superRefine((data, ctx) => {
    if (Object.keys(data).length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: [],
        message: 'Provide at least one field to update',
      });
    }
  });

/** GET /api/projects/:projectId/tasks query. Unknown query parameters are rejected. */
export const listTasksQuerySchema = z.strictObject({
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
    .max(200, 'Search must be at most 200 characters')
    .optional(),
  status: taskStatusSchema.optional(),
  priority: taskPrioritySchema.optional(),
  assignedToId: z.uuid('Assigned user ID must be a valid UUID').optional(),
  sortBy: z
    .enum(SORT_FIELDS, { error: `Sort by must be one of: ${SORT_FIELDS.join(', ')}` })
    .default('createdAt'),
  sortOrder: z
    .enum(SORT_ORDERS, { error: 'Sort order must be asc or desc' })
    .default('desc'),
});

/** Routes under /api/projects/:projectId/tasks. */
export const projectTaskParamsSchema = z.object({
  projectId: z.uuid('Invalid project ID'),
});

/** Routes that use :id for a task. */
export const taskIdParamSchema = z.object({
  id: z.uuid('Invalid task ID'),
});

/** PATCH /api/tasks/:id/assignee body. Send null to unassign. */
export const updateTaskAssigneeSchema = z.strictObject({
  assignedToId: z.uuid('Assigned user ID must be a valid UUID').nullable(),
});
