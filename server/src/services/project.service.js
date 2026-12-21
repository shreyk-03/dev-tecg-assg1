import { ProjectStatus, Role } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { SAFE_USER_SELECT, toProject, toProjectMember } from '../utils/serializers.js';
import { getProjectForManage, getProjectForView } from './projectAccess.js';

const TASKS_CONFLICT_MESSAGE =
  'Cannot delete a project that still has tasks. Delete or move the tasks first.';
const MEMBERSHIP_CONFLICT_MESSAGE = 'This user is already a project member.';

/**
 * Checks that a selected manager exists and is active.
 * The manager is returned as a safe user.
 */
async function ensureManagerCandidate(managerId) {
  const manager = await prisma.user.findUnique({
    where: { id: managerId },
    select: SAFE_USER_SELECT,
  });

  if (!manager) {
    throw new AppError('Validation failed', 400, 'VALIDATION_ERROR', [
      { path: 'managerId', message: 'Selected manager does not exist' },
    ]);
  }

  if (!manager.isActive) {
    throw new AppError('Validation failed', 400, 'VALIDATION_ERROR', [
      { path: 'managerId', message: 'Selected manager is not active' },
    ]);
  }

  return manager;
}

/**
 * Creates a project.
 * - ADMIN may choose any active manager. When managerId is omitted, the admin
 *   becomes the manager.
 * - MANAGER always becomes the manager. Supplying another managerId is 403.
 * - The manager is added as a project member in the same transaction.
 */
export async function createProject(user, input) {
  let managerId;

  if (user.role === Role.ADMIN) {
    managerId = input.managerId ?? user.id;
  } else if (user.role === Role.MANAGER) {
    if (input.managerId && input.managerId !== user.id) {
      throw new AppError(
        'Managers cannot create projects for another manager.',
        403,
        'FORBIDDEN',
      );
    }
    managerId = user.id;
  } else {
    throw new AppError('You do not have permission to access this resource.', 403, 'FORBIDDEN');
  }

  await ensureManagerCandidate(managerId);

  const project = await prisma.$transaction((tx) =>
    tx.project.create({
      data: {
        name: input.name,
        description: input.description ?? null,
        status: input.status ?? ProjectStatus.PLANNING,
        startDate: input.startDate ?? null,
        endDate: input.endDate ?? null,
        managerId,
        // The creator/manager is always a member of the new project.
        members: { create: { userId: managerId } },
      },
      include: { manager: { select: SAFE_USER_SELECT } },
    }),
  );

  return toProject(project);
}

/**
 * Lists projects the user may see, with pagination, search, status filter and
 * sorting.
 * - ADMIN sees all projects.
 * - MANAGER sees projects they manage or belong to.
 * - TEAM_MEMBER sees only projects they belong to.
 */
export async function listProjects(user, query) {
  const { page, limit, search, status, sortBy, sortOrder } = query;
  const skip = (page - 1) * limit;

  const conditions = [];

  if (user.role === Role.MANAGER) {
    conditions.push({
      OR: [{ managerId: user.id }, { members: { some: { userId: user.id } } }],
    });
  } else if (user.role !== Role.ADMIN) {
    conditions.push({ members: { some: { userId: user.id } } });
  }

  if (search) {
    conditions.push({ name: { contains: search, mode: 'insensitive' } });
  }

  if (status) {
    conditions.push({ status });
  }

  let where = {};
  if (conditions.length === 1) {
    where = conditions[0];
  } else if (conditions.length > 1) {
    where = { AND: conditions };
  }

  // A second sort on id keeps pages stable when values are equal.
  const orderBy = [{ [sortBy]: sortOrder }, { id: 'asc' }];

  const [projects, total] = await Promise.all([
    prisma.project.findMany({
      where,
      orderBy,
      skip,
      take: limit,
      include: { manager: { select: SAFE_USER_SELECT } },
    }),
    prisma.project.count({ where }),
  ]);

  return {
    projects: projects.map(toProject),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Returns project details with the manager, the member list and task counts
 * grouped by status.
 * Missing and inaccessible projects both get 404.
 */
export async function getProjectDetails(user, projectId) {
  await getProjectForView(user, projectId);

  const [project, taskGroups] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      include: {
        manager: { select: SAFE_USER_SELECT },
        members: {
          include: { user: { select: SAFE_USER_SELECT } },
          orderBy: { joinedAt: 'asc' },
        },
      },
    }),
    prisma.task.groupBy({
      by: ['status'],
      where: { projectId },
      _count: { _all: true },
    }),
  ]);

  // The project could be deleted between the two queries.
  if (!project) {
    throw new AppError('Project not found.', 404, 'PROJECT_NOT_FOUND');
  }

  const taskCounts = { TODO: 0, IN_PROGRESS: 0, COMPLETED: 0, total: 0 };
  for (const group of taskGroups) {
    const count = group._count?._all ?? 0;
    if (group.status in taskCounts) {
      taskCounts[group.status] = count;
      taskCounts.total += count;
    }
  }

  return {
    project: {
      ...toProject(project),
      members: project.members.map(toProjectMember),
    },
    taskCounts,
  };
}

/**
 * Updates a project.
 * - ADMIN can update every project and can change the manager to another
 *   active user. The new manager is added as a member in the same transaction.
 * - MANAGER can update only projects they manage and cannot change managerId
 *   to another user.
 * - The final date range is checked against stored values too.
 */
export async function updateProject(user, projectId, input) {
  const project = await getProjectForManage(user, projectId);

  const hasManagerChange =
    input.managerId !== undefined && input.managerId !== project.managerId;

  if (hasManagerChange) {
    if (user.role !== Role.ADMIN) {
      throw new AppError(
        'Managers cannot change the project manager.',
        403,
        'FORBIDDEN',
      );
    }
    await ensureManagerCandidate(input.managerId);
  }

  const nextStartDate = input.startDate !== undefined ? input.startDate : project.startDate;
  const nextEndDate = input.endDate !== undefined ? input.endDate : project.endDate;

  if (nextStartDate && nextEndDate && nextEndDate.getTime() < nextStartDate.getTime()) {
    throw new AppError('Validation failed', 400, 'VALIDATION_ERROR', [
      { path: 'endDate', message: 'End date cannot be earlier than start date' },
    ]);
  }

  const data = {};
  for (const field of ['name', 'description', 'status', 'startDate', 'endDate']) {
    if (input[field] !== undefined) {
      data[field] = input[field];
    }
  }
  if (hasManagerChange) {
    data.managerId = input.managerId;
  }

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.project.update({
      where: { id: projectId },
      data,
      include: { manager: { select: SAFE_USER_SELECT } },
    });

    if (hasManagerChange) {
      // Keep the new manager on the member list. Upsert keeps this safe when
      // the new manager is already a member.
      await tx.projectMember.upsert({
        where: { projectId_userId: { projectId, userId: input.managerId } },
        update: {},
        create: { projectId, userId: input.managerId },
      });
    }

    return result;
  });

  return toProject(updated);
}

/**
 * Deletes a project.
 * Project membership rows are removed by the database (onDelete: Cascade).
 * Tasks block deletion (onDelete: Restrict). The service checks task count
 * first and also maps foreign key errors to 409, without bypassing database
 * constraints.
 */
export async function deleteProject(user, projectId) {
  await getProjectForManage(user, projectId);

  const taskCount = await prisma.task.count({ where: { projectId } });
  if (taskCount > 0) {
    throw new AppError(TASKS_CONFLICT_MESSAGE, 409, 'PROJECT_HAS_TASKS');
  }

  try {
    await prisma.project.delete({ where: { id: projectId } });
  } catch (error) {
    if (error?.code === 'P2003' || error?.code === 'P2014') {
      throw new AppError(TASKS_CONFLICT_MESSAGE, 409, 'PROJECT_HAS_TASKS');
    }
    if (error?.code === 'P2025') {
      throw new AppError('Project not found.', 404, 'PROJECT_NOT_FOUND');
    }
    throw error;
  }

  return { id: projectId };
}

/**
 * Lists project members with safe user details.
 * Everyone who can view the project can read the member list.
 */
export async function listProjectMembers(user, projectId) {
  await getProjectForView(user, projectId);

  const members = await prisma.projectMember.findMany({
    where: { projectId },
    include: { user: { select: SAFE_USER_SELECT } },
    orderBy: { joinedAt: 'asc' },
  });

  return members.map(toProjectMember);
}

/**
 * Adds an active user to a project.
 * Only ADMIN and the project manager can add members.
 */
export async function addProjectMember(user, projectId, { userId }) {
  await getProjectForManage(user, projectId);

  const targetUser = await prisma.user.findUnique({
    where: { id: userId },
    select: SAFE_USER_SELECT,
  });

  if (!targetUser) {
    throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
  }

  if (!targetUser.isActive) {
    throw new AppError('Validation failed', 400, 'VALIDATION_ERROR', [
      { path: 'userId', message: 'Selected user is not active' },
    ]);
  }

  const existing = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
    select: { id: true },
  });

  if (existing) {
    throw new AppError(MEMBERSHIP_CONFLICT_MESSAGE, 409, 'MEMBERSHIP_EXISTS');
  }

  try {
    const member = await prisma.projectMember.create({
      data: { projectId, userId },
      include: { user: { select: SAFE_USER_SELECT } },
    });
    return toProjectMember(member);
  } catch (error) {
    // Handles two add requests for the same user at the same time.
    if (error?.code === 'P2002') {
      throw new AppError(MEMBERSHIP_CONFLICT_MESSAGE, 409, 'MEMBERSHIP_EXISTS');
    }
    throw error;
  }
}

/**
 * Removes a member from a project.
 * - Only ADMIN and the project manager can remove members.
 * - The project manager cannot be removed from the member list.
 */
export async function removeProjectMember(user, projectId, userId) {
  const project = await getProjectForManage(user, projectId);

  if (userId === project.managerId) {
    throw new AppError(
      'The project manager cannot be removed from the project.',
      409,
      'PROJECT_MANAGER_MEMBERSHIP',
    );
  }

  const membership = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
    select: { id: true },
  });

  if (!membership) {
    throw new AppError('Project member not found.', 404, 'MEMBERSHIP_NOT_FOUND');
  }

  try {
    await prisma.projectMember.delete({
      where: { projectId_userId: { projectId, userId } },
    });
  } catch (error) {
    if (error?.code === 'P2025') {
      throw new AppError('Project member not found.', 404, 'MEMBERSHIP_NOT_FOUND');
    }
    throw error;
  }

  return { userId };
}
