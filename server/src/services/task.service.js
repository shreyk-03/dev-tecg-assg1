import { TaskPriority, TaskStatus } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { SAFE_USER_SELECT, toTask } from '../utils/serializers.js';
import { getProjectForManage, getProjectForView } from './projectAccess.js';
import {
  assertTaskProjectView,
  getTaskForManage,
  getTaskForUpdate,
} from './taskAccess.js';

const TASK_NOT_FOUND_MESSAGE = 'Task not found.';

// Safe relations loaded for task responses.
const TASK_INCLUDE = {
  project: { select: { id: true, name: true, status: true, managerId: true } },
  assignee: { select: SAFE_USER_SELECT },
  createdBy: { select: SAFE_USER_SELECT },
};

// List rows do not need the project relation because the project is in the URL.
const TASK_LIST_INCLUDE = {
  assignee: { select: SAFE_USER_SELECT },
  createdBy: { select: SAFE_USER_SELECT },
};

/**
 * Checks that an assigned user exists, is active and belongs to the project.
 * The user is optional on tasks. Returns the safe user.
 */
async function ensureAssigneeCandidate(projectId, userId) {
  const candidate = await prisma.user.findUnique({
    where: { id: userId },
    select: SAFE_USER_SELECT,
  });

  if (!candidate) {
    throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
  }

  if (!candidate.isActive) {
    throw new AppError('Validation failed', 400, 'VALIDATION_ERROR', [
      { path: 'assignedToId', message: 'Selected user is not active' },
    ]);
  }

  const membership = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
    select: { id: true },
  });

  if (!membership) {
    throw new AppError('Validation failed', 400, 'VALIDATION_ERROR', [
      { path: 'assignedToId', message: 'Selected user is not a project member' },
    ]);
  }

  return candidate;
}

async function updateTaskRecord(taskId, data) {
  try {
    return await prisma.task.update({
      where: { id: taskId },
      data,
      include: TASK_INCLUDE,
    });
  } catch (error) {
    if (error?.code === 'P2025') {
      throw new AppError(TASK_NOT_FOUND_MESSAGE, 404, 'TASK_NOT_FOUND');
    }
    if (error?.code === 'P2003') {
      throw new AppError('This operation conflicts with a related record.', 409, 'RELATED_CONFLICT');
    }
    throw error;
  }
}

/**
 * Creates a task inside a project.
 * - ADMIN: any project.
 * - MANAGER: only projects they manage.
 * - TEAM_MEMBER: forbidden (route guard).
 * The assignee is optional. When present, the user must exist, be active and
 * be a member of the project.
 */
export async function createTask(user, projectId, input) {
  await getProjectForManage(user, projectId);

  if (input.assignedToId) {
    await ensureAssigneeCandidate(projectId, input.assignedToId);
  }

  const task = await prisma.task.create({
    data: {
      title: input.title,
      description: input.description ?? null,
      status: input.status ?? TaskStatus.TODO,
      priority: input.priority ?? TaskPriority.MEDIUM,
      dueDate: input.dueDate ?? null,
      projectId,
      assigneeId: input.assignedToId ?? null,
      createdById: user.id,
    },
    include: TASK_INCLUDE,
  });

  return toTask(task);
}

/**
 * Lists tasks in one project with pagination, search, filters and sorting.
 * The caller must be able to view the project (same rules as project details).
 * All filters run in the database query.
 */
export async function listTasks(user, projectId, query) {
  await getProjectForView(user, projectId);

  const { page, limit, search, status, priority, assignedToId, sortBy, sortOrder } = query;
  const skip = (page - 1) * limit;

  const conditions = [{ projectId }];

  if (search) {
    conditions.push({ title: { contains: search, mode: 'insensitive' } });
  }
  if (status) {
    conditions.push({ status });
  }
  if (priority) {
    conditions.push({ priority });
  }
  if (assignedToId) {
    conditions.push({ assigneeId: assignedToId });
  }

  const where = conditions.length === 1 ? conditions[0] : { AND: conditions };

  // A second sort on id keeps pages stable when values are equal.
  const orderBy = [{ [sortBy]: sortOrder }, { id: 'asc' }];

  const [tasks, total] = await Promise.all([
    prisma.task.findMany({
      where,
      orderBy,
      skip,
      take: limit,
      include: TASK_LIST_INCLUDE,
    }),
    prisma.task.count({ where }),
  ]);

  return {
    tasks: tasks.map(toTask),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Returns one task with safe project, assignee and creator details.
 * Missing and inaccessible tasks both get 404.
 */
export async function getTaskDetails(user, taskId) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    include: TASK_INCLUDE,
  });

  if (!task) {
    throw new AppError(TASK_NOT_FOUND_MESSAGE, 404, 'TASK_NOT_FOUND');
  }

  await assertTaskProjectView(user, task.projectId);

  return toTask(task);
}

/**
 * Updates a task.
 * - ADMIN or the project manager: any field.
 * - Assigned TEAM_MEMBER: status only. Any other field gets 403.
 * Moving a task needs management access to the target project. The final
 * assignee must be active and a member of the final project.
 */
export async function updateTask(user, taskId, input) {
  const { task, mode } = await getTaskForUpdate(user, taskId);

  if (mode === 'status-only') {
    const keys = Object.keys(input);
    if (keys.some((key) => key !== 'status')) {
      throw new AppError(
        'Team members can only update the status of a task assigned to them.',
        403,
        'FORBIDDEN',
      );
    }

    const updated = await updateTaskRecord(taskId, { status: input.status });
    return toTask(updated);
  }

  const projectChanged = input.projectId !== undefined && input.projectId !== task.projectId;

  if (projectChanged) {
    // The target project must exist and be manageable by the caller.
    await getProjectForManage(user, input.projectId);
  }

  const effectiveProjectId = projectChanged ? input.projectId : task.projectId;
  const effectiveAssigneeId =
    input.assignedToId !== undefined ? input.assignedToId : task.assigneeId;

  if (
    effectiveAssigneeId &&
    (input.assignedToId !== undefined || projectChanged)
  ) {
    await ensureAssigneeCandidate(effectiveProjectId, effectiveAssigneeId);
  }

  const data = {};
  for (const field of ['title', 'description', 'status', 'priority', 'dueDate', 'projectId']) {
    if (input[field] !== undefined) {
      data[field] = input[field];
    }
  }
  if (input.assignedToId !== undefined) {
    data.assigneeId = input.assignedToId;
  }

  const updated = await updateTaskRecord(taskId, data);
  return toTask(updated);
}

/**
 * Deletes a task. Only ADMIN or the project manager can delete.
 * Only the task row is removed; no other data is deleted.
 */
export async function deleteTask(user, taskId) {
  await getTaskForManage(user, taskId);

  try {
    await prisma.task.delete({ where: { id: taskId } });
  } catch (error) {
    if (error?.code === 'P2025') {
      throw new AppError(TASK_NOT_FOUND_MESSAGE, 404, 'TASK_NOT_FOUND');
    }
    throw error;
  }

  return { id: taskId };
}

/**
 * Assigns, reassigns or unassigns a task.
 * Only ADMIN or the project manager can do this (route guard + task access).
 * Send assignedToId: null to unassign.
 */
export async function updateTaskAssignee(user, taskId, { assignedToId }) {
  const { task } = await getTaskForManage(user, taskId);

  if (assignedToId !== null) {
    await ensureAssigneeCandidate(task.projectId, assignedToId);
  }

  const updated = await updateTaskRecord(taskId, { assigneeId: assignedToId });
  return toTask(updated);
}
