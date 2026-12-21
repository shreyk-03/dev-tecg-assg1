import { Role } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';

/**
 * Reusable project authorization helper.
 * Every project endpoint calls one of these functions, so access rules live in
 * one place.
 *
 * Rules:
 * - ADMIN can view and manage every project.
 * - MANAGER can view projects they manage or belong to, and can manage only
 *   projects they manage.
 * - TEAM_MEMBER can view projects they belong to and cannot manage projects.
 */

async function loadProjectWithMembership(userId, projectId) {
  return prisma.project.findUnique({
    where: { id: projectId },
    include: {
      members: {
        where: { userId },
        select: { id: true, userId: true },
      },
    },
  });
}

/**
 * Loads a project for viewing.
 * A missing project and an inaccessible project both get 404, so the API does
 * not reveal that a project exists to users who cannot see it.
 */
export async function getProjectForView(user, projectId) {
  const project = await loadProjectWithMembership(user.id, projectId);
  const isMember = Boolean(project) && project.members.length > 0;

  let allowed = false;
  if (project) {
    if (user.role === Role.ADMIN) {
      allowed = true;
    } else if (user.role === Role.MANAGER) {
      allowed = project.managerId === user.id || isMember;
    } else {
      // TEAM_MEMBER: only projects they belong to.
      allowed = isMember;
    }
  }

  if (!allowed) {
    throw new AppError('Project not found.', 404, 'PROJECT_NOT_FOUND');
  }

  return project;
}

/**
 * Loads a project for changes (update, delete, membership changes).
 * - Missing project: 404.
 * - ADMIN: allowed.
 * - MANAGER: allowed only when they manage the project.
 * - Everyone else: 403.
 */
export async function getProjectForManage(user, projectId) {
  const project = await loadProjectWithMembership(user.id, projectId);

  if (!project) {
    throw new AppError('Project not found.', 404, 'PROJECT_NOT_FOUND');
  }

  if (user.role === Role.ADMIN) {
    return project;
  }

  if (user.role === Role.MANAGER && project.managerId === user.id) {
    return project;
  }

  throw new AppError('You do not have permission to access this resource.', 403, 'FORBIDDEN');
}
