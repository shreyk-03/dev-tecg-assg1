/**
 * Prisma select for user relations. Keeps every field toSafeUser needs and
 * never loads passwordHash from the database.
 */
export const SAFE_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
};

/**
 * Returns a safe user object for API responses.
 * Only whitelisted fields are copied, so passwordHash can never leak.
 */
export function toSafeUser(user) {
  if (!user) {
    return null;
  }

  const { id, name, email, role, isActive, createdAt, updatedAt } = user;
  return { id, name, email, role, isActive, createdAt, updatedAt };
}

/**
 * Returns a project object for API responses.
 * When the manager relation was loaded, it is returned as a safe user.
 */
export function toProject(project) {
  if (!project) {
    return null;
  }

  const { id, name, description, status, startDate, endDate, managerId, createdAt, updatedAt } =
    project;
  const result = {
    id,
    name,
    description,
    status,
    startDate,
    endDate,
    managerId,
    createdAt,
    updatedAt,
  };

  if (project.manager) {
    result.manager = toSafeUser(project.manager);
  }

  return result;
}

/**
 * Returns a project membership for API responses.
 * When the user relation was loaded, it is returned as a safe user.
 */
export function toProjectMember(member) {
  if (!member) {
    return null;
  }

  const { id, projectId, userId, joinedAt, user } = member;
  const result = { id, projectId, userId, joinedAt };

  if (user) {
    result.user = toSafeUser(user);
  }

  return result;
}

/**
 * Returns a task object for API responses.
 * The API field assignedToId maps to the database field assigneeId.
 * When relations were loaded, assignee and createdBy are safe user objects and
 * project is a small safe project summary.
 */
export function toTask(task) {
  if (!task) {
    return null;
  }

  const {
    id,
    title,
    description,
    status,
    priority,
    dueDate,
    projectId,
    assigneeId,
    createdById,
    createdAt,
    updatedAt,
  } = task;

  const result = {
    id,
    title,
    description,
    status,
    priority,
    dueDate,
    projectId,
    assignedToId: assigneeId ?? null,
    createdById,
    createdAt,
    updatedAt,
  };

  if (task.assignee !== undefined) {
    result.assignee = toSafeUser(task.assignee);
  }

  if (task.createdBy !== undefined) {
    result.createdBy = toSafeUser(task.createdBy);
  }

  if (task.project) {
    result.project = {
      id: task.project.id,
      name: task.project.name,
      status: task.project.status,
      managerId: task.project.managerId,
    };
  }

  return result;
}
