import { getProject, listProjects } from '../api/projects.js';
import { listTasks } from '../api/tasks.js';

/**
 * Small helpers that combine the existing project and task API calls.
 * The backend has no global task listing endpoint, so cross-project task data
 * is loaded from the projects the user can access and then merged.
 */

export const MAX_PROJECTS_LOADED = 100;
export const MAX_TASKS_PER_PROJECT = 100;

function projectSummary(project) {
  return {
    id: project.id,
    name: project.name,
    status: project.status,
    managerId: project.managerId,
  };
}

/**
 * Loads the project list the user can access. One request, maximum 100 rows.
 * `total` is the server total, which may be larger than the loaded rows.
 */
export async function loadProjectList() {
  const data = await listProjects({
    page: 1,
    limit: MAX_PROJECTS_LOADED,
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });
  const projects = data?.projects ?? [];
  const total = data?.pagination?.total ?? projects.length;
  return { projects, total };
}

/**
 * Loads project totals and active/completed counts for the dashboard.
 * When the user has more than 100 projects, two small count queries fill the
 * active and completed counts. A failed count query returns null, not zero.
 */
export async function loadProjectSummary() {
  const data = await listProjects({
    page: 1,
    limit: MAX_PROJECTS_LOADED,
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });
  const projects = data?.projects ?? [];
  const total = data?.pagination?.total ?? projects.length;

  let activeCount;
  let completedCount;
  let countsError = '';

  if (total > projects.length) {
    const [active, completed] = await Promise.allSettled([
      listProjects({ page: 1, limit: 1, status: 'ACTIVE' }),
      listProjects({ page: 1, limit: 1, status: 'COMPLETED' }),
    ]);
    activeCount =
      active.status === 'fulfilled' ? (active.value?.pagination?.total ?? 0) : null;
    completedCount =
      completed.status === 'fulfilled' ? (completed.value?.pagination?.total ?? 0) : null;
    if (activeCount === null || completedCount === null) {
      countsError = 'Some project status counts could not be loaded.';
    }
  } else {
    activeCount = projects.filter((project) => project.status === 'ACTIVE').length;
    completedCount = projects.filter((project) => project.status === 'COMPLETED').length;
  }

  return { projects, total, activeCount, completedCount, countsError };
}

/**
 * Loads tasks assigned to one user across the given projects.
 * Filters, search and sorting are sent to the task API for each project.
 * A failed project does not stop the other projects. `truncated` is true when
 * a project has more matching tasks than the per-project limit.
 */
export async function loadMyTasksAcrossProjects(projects, userId, options = {}) {
  const {
    search = '',
    status = '',
    priority = '',
    sortBy = 'dueDate',
    sortOrder = 'asc',
  } = options;

  const params = {
    page: 1,
    limit: MAX_TASKS_PER_PROJECT,
    assignedToId: userId,
    sortBy,
    sortOrder,
  };
  if (search) params.search = search;
  if (status) params.status = status;
  if (priority) params.priority = priority;

  const results = await Promise.allSettled(
    projects.map((project) => listTasks(project.id, params)),
  );

  const tasks = [];
  const failedProjects = [];
  let truncated = false;

  results.forEach((result, index) => {
    const project = projects[index];
    if (result.status === 'rejected') {
      failedProjects.push({ project, error: result.reason });
      return;
    }
    const data = result.value ?? {};
    const list = Array.isArray(data.tasks) ? data.tasks : [];
    const total = data.pagination?.total ?? list.length;
    if (total > list.length) truncated = true;
    for (const task of list) {
      tasks.push({ ...task, project: projectSummary(project) });
    }
  });

  return { tasks, failedProjects, truncated };
}

/**
 * Loads task counts for the given projects from the project details endpoint.
 * Failed projects are returned separately. Counts only include loaded data.
 */
export async function loadProjectTaskCounts(projects) {
  const results = await Promise.allSettled(projects.map((project) => getProject(project.id)));
  const counts = { TODO: 0, IN_PROGRESS: 0, COMPLETED: 0, total: 0 };
  const failedProjects = [];

  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      failedProjects.push({ project: projects[index], error: result.reason });
      return;
    }
    const taskCounts = result.value?.taskCounts ?? {};
    counts.TODO += taskCounts.TODO ?? 0;
    counts.IN_PROGRESS += taskCounts.IN_PROGRESS ?? 0;
    counts.COMPLETED += taskCounts.COMPLETED ?? 0;
    counts.total += taskCounts.total ?? 0;
  });

  return { counts, failedProjects, totalProjects: projects.length };
}
