import { Role } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { getProjectForManage, getProjectForView } from './projectAccess.js';

/**
 * Reusable task authorization helpers.
 * Project access rules stay in projectAccess.js; these helpers load a task and
 * apply the project rules on top.
 *
 * Rules:
 * - Task viewing: same as project viewing (missing or inaccessible task: 404).
 * - Task management (delete, assignment): ADMIN or the manager of the project.
 * - Task update: ADMIN or the project manager change any field. An assigned
 *   TEAM_MEMBER can change only the status.
 */

const TASK_NOT_FOUND_MESSAGE = 'Task not found.';
const FORBIDDEN_MESSAGE = 'You do not have permission to access this resource.';

/** Loads a task by ID. Throws 404 when it does not exist. */
export async function findTaskOrThrow(taskId) {
  const task = await prisma.task.findUnique({ where: { id: taskId } });

  if (!task) {
    throw new AppError(TASK_NOT_FOUND_MESSAGE, 404, 'TASK_NOT_FOUND');
  }

  return task;
}

/**
 * Checks project view access for a task.
 * A project the user cannot see becomes a 404 task error, so the API does not
 * reveal that the task exists.
 */
export async function assertTaskProjectView(user, projectId) {
  try {
    return await getProjectForView(user, projectId);
  } catch (error) {
    if (error instanceof AppError && error.statusCode === 404) {
      throw new AppError(TASK_NOT_FOUND_MESSAGE, 404, 'TASK_NOT_FOUND');
    }
    throw error;
  }
}

/**
 * Loads a task for management actions (delete, assignment).
 * - Missing task: 404.
 * - ADMIN: allowed.
 * - MANAGER: allowed only when they manage the task's project.
 * - Everyone else: 403.
 */
export async function getTaskForManage(user, taskId) {
  const task = await findTaskOrThrow(taskId);
  const project = await getProjectForManage(user, task.projectId);
  return { task, project };
}

/**
 * Loads a task for update and tells which update mode the user has.
 * - Missing task: 404.
 * - ADMIN or the project manager: `full` mode (all fields).
 * - Assigned TEAM_MEMBER who can view the project: `status-only` mode.
 * - Other users: 403.
 */
export async function getTaskForUpdate(user, taskId) {
  const task = await findTaskOrThrow(taskId);

  if (user.role === Role.ADMIN || user.role === Role.MANAGER) {
    const project = await getProjectForManage(user, task.projectId);
    return { task, project, mode: 'full' };
  }

  if (task.assigneeId !== user.id) {
    throw new AppError(FORBIDDEN_MESSAGE, 403, 'FORBIDDEN');
  }

  try {
    const project = await getProjectForView(user, task.projectId);
    return { task, project, mode: 'status-only' };
  } catch (error) {
    if (error instanceof AppError && error.statusCode === 404) {
      throw new AppError(FORBIDDEN_MESSAGE, 403, 'FORBIDDEN');
    }
    throw error;
  }
}
