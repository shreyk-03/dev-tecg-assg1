import { Router } from 'express';
import { Role } from '@prisma/client';
import {
  createTask,
  deleteTask,
  getTaskById,
  listTasks,
  updateTask,
  updateTaskAssignee,
} from '../controllers/task.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireActiveUser } from '../middleware/requireActiveUser.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import {
  createTaskSchema,
  listTasksQuerySchema,
  projectTaskParamsSchema,
  taskIdParamSchema,
  updateTaskAssigneeSchema,
  updateTaskSchema,
} from '../validators/task.validator.js';

const canManageTasks = requireRole(Role.ADMIN, Role.MANAGER);

/**
 * Routes mounted at /api/projects/:projectId/tasks.
 * mergeParams lets this router read :projectId from the parent path.
 */
export const projectTaskRouter = Router({ mergeParams: true });

projectTaskRouter.use(authenticate, requireActiveUser);

projectTaskRouter
  .route('/')
  .get(
    validate(projectTaskParamsSchema, 'params'),
    validate(listTasksQuerySchema, 'query'),
    listTasks,
  )
  .post(
    canManageTasks,
    validate(projectTaskParamsSchema, 'params'),
    validate(createTaskSchema, 'body'),
    createTask,
  );

/**
 * Routes mounted at /api/tasks.
 */
const taskRouter = Router();

taskRouter.use(authenticate, requireActiveUser);

taskRouter.patch(
  '/:id/assignee',
  canManageTasks,
  validate(taskIdParamSchema, 'params'),
  validate(updateTaskAssigneeSchema, 'body'),
  updateTaskAssignee,
);

taskRouter
  .route('/:id')
  .get(validate(taskIdParamSchema, 'params'), getTaskById)
  .patch(
    validate(taskIdParamSchema, 'params'),
    validate(updateTaskSchema, 'body'),
    updateTask,
  )
  .delete(canManageTasks, validate(taskIdParamSchema, 'params'), deleteTask);

export default taskRouter;
