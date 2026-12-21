import { canManageProject, formatDate, isUuid, toDateInputValue } from './projects.js';

/**
 * Shared task constants, display helpers, UI permission checks and form
 * validation. The backend stays the source of truth for permissions and rules.
 */

export const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'COMPLETED'];

export const TASK_STATUS_LABELS = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
};

export const TASK_STATUS_BADGE_CLASSES = {
  TODO: 'bg-slate-100 text-slate-700',
  IN_PROGRESS: 'bg-amber-50 text-amber-800',
  COMPLETED: 'bg-emerald-50 text-emerald-700',
};

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

export const TASK_PRIORITY_LABELS = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  URGENT: 'Urgent',
};

export const TASK_PRIORITY_BADGE_CLASSES = {
  LOW: 'bg-slate-100 text-slate-700',
  MEDIUM: 'bg-sky-50 text-sky-700',
  HIGH: 'bg-amber-50 text-amber-800',
  URGENT: 'bg-red-50 text-red-700',
};

export const TASK_SORT_OPTIONS = [
  { value: 'createdAt', label: 'Newest created' },
  { value: 'title', label: 'Title' },
  { value: 'dueDate', label: 'Due date' },
  { value: 'priority', label: 'Priority' },
  { value: 'status', label: 'Status' },
];

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function taskStatusLabel(status) {
  return TASK_STATUS_LABELS[status] ?? status ?? 'Unknown';
}

export function taskPriorityLabel(priority) {
  return TASK_PRIORITY_LABELS[priority] ?? priority ?? 'Unknown';
}

// UI-only permission checks. The backend checks every request again.

/** ADMIN or the project manager can create a task in the project. */
export function canCreateTask(user, project) {
  if (!user || !project) return false;
  return user.role !== 'TEAM_MEMBER' && canManageProject(user, project);
}

/** ADMIN or the project manager can edit, assign and delete the task. */
export function canManageTask(user, task) {
  if (!user || !task?.project) return false;
  return user.role !== 'TEAM_MEMBER' && canManageProject(user, task.project);
}

/** ADMIN, project manager, or the assigned team member can update status. */
export function canUpdateTaskStatus(user, task) {
  if (!user || !task) return false;
  if (canManageTask(user, task)) return true;
  return user.role === 'TEAM_MEMBER' && task.assignedToId === user.id;
}

function isValidDateInput(value) {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Checks task form values against the backend rules in
 * server/src/validators/task.validator.js.
 * eligibleAssigneeIds is an optional list of project member user IDs.
 */
export function validateTaskForm(values, { eligibleAssigneeIds = null } = {}) {
  const errors = {};

  const title = String(values.title ?? '').trim();
  if (!title) {
    errors.title = 'Task title is required';
  } else if (title.length > 200) {
    errors.title = 'Task title must be at most 200 characters';
  }

  if (String(values.description ?? '').trim().length > 2000) {
    errors.description = 'Description must be at most 2000 characters';
  }

  if (!TASK_STATUSES.includes(values.status)) {
    errors.status = `Status must be one of: ${TASK_STATUSES.join(', ')}`;
  }

  if (!TASK_PRIORITIES.includes(values.priority)) {
    errors.priority = `Priority must be one of: ${TASK_PRIORITIES.join(', ')}`;
  }

  const dueDate = String(values.dueDate ?? '').trim();
  if (dueDate && !isValidDateInput(dueDate)) {
    errors.dueDate = 'Due date must be a valid date';
  }

  const assignedToId = String(values.assignedToId ?? '').trim();
  if (assignedToId) {
    if (!isUuid(assignedToId)) {
      errors.assignedToId = 'Assignee must be a valid user';
    } else if (eligibleAssigneeIds && !eligibleAssigneeIds.includes(assignedToId)) {
      errors.assignedToId = 'Selected user is not a project member';
    }
  }

  return errors;
}

/**
 * Builds the request body for create and update.
 * Empty optional fields are sent as null, which clears the stored value.
 */
export function buildTaskPayload(values) {
  const description = String(values.description ?? '').trim();
  return {
    title: String(values.title ?? '').trim(),
    description: description || null,
    status: values.status,
    priority: values.priority,
    dueDate: String(values.dueDate ?? '').trim() || null,
    assignedToId: String(values.assignedToId ?? '').trim() || null,
  };
}

export const TASK_STATUS_ORDER = { TODO: 0, IN_PROGRESS: 1, COMPLETED: 2 };
export const TASK_PRIORITY_ORDER = { LOW: 0, MEDIUM: 1, HIGH: 2, URGENT: 3 };

/** Today's date in UTC as YYYY-MM-DD, the same form used by date inputs. */
export function todayUtcDate() {
  return new Date().toISOString().slice(0, 10);
}

/** True when a task is not completed and its due date is before today (UTC). */
export function isTaskOverdue(task, today = todayUtcDate()) {
  if (!task?.dueDate || task.status === 'COMPLETED') return false;
  const due = toDateInputValue(task.dueDate);
  return Boolean(due) && due < today;
}

/** True when a task is not completed and its due date is today or later (UTC). */
export function isTaskUpcoming(task, today = todayUtcDate()) {
  if (!task?.dueDate || task.status === 'COMPLETED') return false;
  const due = toDateInputValue(task.dueDate);
  return Boolean(due) && due >= today;
}

function compareTasks(a, b, sortBy, sortOrder) {
  const direction = sortOrder === 'asc' ? 1 : -1;

  if (sortBy === 'dueDate') {
    const aEmpty = !a.dueDate;
    const bEmpty = !b.dueDate;
    if (aEmpty || bEmpty) {
      if (aEmpty && bEmpty) return 0;
      // Matches PostgreSQL: nulls first in ascending order, last in descending.
      if (aEmpty) return sortOrder === 'asc' ? -1 : 1;
      return sortOrder === 'asc' ? 1 : -1;
    }
    const diff = new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
    return Number.isNaN(diff) ? 0 : diff * direction;
  }

  if (sortBy === 'priority') {
    const diff = (TASK_PRIORITY_ORDER[a.priority] ?? 0) - (TASK_PRIORITY_ORDER[b.priority] ?? 0);
    return diff * direction;
  }

  if (sortBy === 'status') {
    const diff = (TASK_STATUS_ORDER[a.status] ?? 0) - (TASK_STATUS_ORDER[b.status] ?? 0);
    return diff * direction;
  }

  if (sortBy === 'title') {
    return String(a.title ?? '').toLowerCase().localeCompare(String(b.title ?? '').toLowerCase()) * direction;
  }

  const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  return Number.isNaN(diff) ? 0 : diff * direction;
}

/** Sorts merged tasks the same way the task API sorts one project. */
export function sortTasks(tasks, sortBy = 'createdAt', sortOrder = 'desc') {
  return [...tasks].sort((a, b) => {
    const first = compareTasks(a, b, sortBy, sortOrder);
    if (first !== 0) return first;
    return String(a.id ?? '').localeCompare(String(b.id ?? ''));
  });
}

/** Counts tasks by status plus the overdue count for a list of tasks. */
export function summarizeMyTasks(tasks) {
  const summary = { total: tasks.length, TODO: 0, IN_PROGRESS: 0, COMPLETED: 0, overdue: 0 };
  for (const task of tasks) {
    if (task.status in summary && task.status !== 'total' && task.status !== 'overdue') {
      summary[task.status] += 1;
    }
    if (isTaskOverdue(task)) summary.overdue += 1;
  }
  return summary;
}

export { formatDate, toDateInputValue };
