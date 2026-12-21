import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, RefreshCw, Search } from 'lucide-react';
import { updateTask } from '../api/tasks.js';
import Alert from '../components/Alert.jsx';
import TaskPriorityBadge from '../components/TaskPriorityBadge.jsx';
import TaskStatusBadge from '../components/TaskStatusBadge.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { SORT_ORDER_OPTIONS, formatDate } from '../lib/projects.js';
import {
  TASK_PRIORITIES,
  TASK_SORT_OPTIONS,
  TASK_STATUSES,
  canManageTask,
  canUpdateTaskStatus,
  sortTasks,
  taskPriorityLabel,
  taskStatusLabel,
} from '../lib/tasks.js';
import {
  MAX_PROJECTS_LOADED,
  MAX_TASKS_PER_PROJECT,
  loadMyTasksAcrossProjects,
  loadProjectList,
} from '../lib/taskData.js';

const PAGE_SIZE = 10;
const DEFAULT_FILTERS = {
  search: '',
  status: '',
  priority: '',
  sortBy: 'dueDate',
  sortOrder: 'asc',
};

const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 disabled:cursor-not-allowed disabled:bg-slate-50';

const secondaryButtonClass =
  'rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-60';

const actionLinkClass =
  'rounded-md px-2 py-1 text-xs font-medium text-indigo-600 transition hover:bg-indigo-50 hover:text-indigo-700';

/**
 * Tasks assigned to the signed-in user across the projects they can access.
 * Search, filters and sorting are sent to the task API for each project, then
 * the results are merged, sorted and paginated in the browser.
 */
export default function MyTasksPage() {
  const { user } = useAuth();

  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [tasksReloadKey, setTasksReloadKey] = useState(0);

  const [projectsState, setProjectsState] = useState({
    status: 'loading',
    projects: [],
    total: 0,
    error: '',
  });
  const [tasksState, setTasksState] = useState({
    status: 'loading',
    tasks: [],
    failedProjects: [],
    truncated: false,
    error: '',
  });

  const [statusDrafts, setStatusDrafts] = useState({});
  const [savingId, setSavingId] = useState('');
  const [statusError, setStatusError] = useState('');
  const [notice, setNotice] = useState('');

  const projectKeyRef = useRef('');
  const projectRequestRef = useRef(0);
  const tasksKeyRef = useRef('');
  const tasksRequestRef = useRef(0);

  // Load the accessible projects. The key guard skips the second StrictMode run.
  useEffect(() => {
    const key = `${user.id}:${refreshKey}`;
    if (projectKeyRef.current === key) return;
    projectKeyRef.current = key;
    const requestId = ++projectRequestRef.current;

    setProjectsState((current) => ({ ...current, status: 'loading', error: '' }));

    loadProjectList()
      .then((data) => {
        if (projectRequestRef.current !== requestId) return;
        setProjectsState({
          status: 'ready',
          projects: data.projects,
          total: data.total,
          error: '',
        });
      })
      .catch((error) => {
        if (projectRequestRef.current !== requestId) return;
        const message = error.message || 'Could not load your projects.';
        setProjectsState({ status: 'error', projects: [], total: 0, error: message });
        setTasksState({
          status: 'error',
          tasks: [],
          failedProjects: [],
          truncated: false,
          error: message,
        });
      });
  }, [user.id, refreshKey]);

  const projectIdsKey = projectsState.projects.map((project) => project.id).join(',');

  // Load the user's tasks per project with the active filters.
  useEffect(() => {
    if (projectsState.status !== 'ready') return;
    const key = [
      user.id,
      refreshKey,
      tasksReloadKey,
      filters.search,
      filters.status,
      filters.priority,
      filters.sortBy,
      filters.sortOrder,
      projectIdsKey,
    ].join('|');
    if (tasksKeyRef.current === key) return;
    tasksKeyRef.current = key;
    const requestId = ++tasksRequestRef.current;

    const projects = projectsState.projects;
    setStatusError('');

    if (projects.length === 0) {
      setTasksState({
        status: 'ready',
        tasks: [],
        failedProjects: [],
        truncated: false,
        error: '',
      });
      return;
    }

    setTasksState({ status: 'loading', tasks: [], failedProjects: [], truncated: false, error: '' });

    loadMyTasksAcrossProjects(projects, user.id, filters)
      .then((result) => {
        if (tasksRequestRef.current !== requestId) return;
        if (result.failedProjects.length === projects.length) {
          setTasksState({
            status: 'error',
            tasks: [],
            failedProjects: result.failedProjects,
            truncated: result.truncated,
            error: result.failedProjects[0]?.error?.message || 'Could not load your tasks.',
          });
          return;
        }
        const sorted = sortTasks(result.tasks, filters.sortBy, filters.sortOrder);
        setTasksState({
          status: 'ready',
          tasks: sorted,
          failedProjects: result.failedProjects,
          truncated: result.truncated,
          error: '',
        });
        const drafts = {};
        for (const task of sorted) drafts[task.id] = task.status;
        setStatusDrafts(drafts);
      })
      .catch((error) => {
        if (tasksRequestRef.current !== requestId) return;
        setTasksState({
          status: 'error',
          tasks: [],
          failedProjects: [],
          truncated: false,
          error: error.message || 'Could not load your tasks.',
        });
      });
  }, [
    projectsState.status,
    projectsState.projects,
    projectIdsKey,
    user.id,
    refreshKey,
    tasksReloadKey,
    filters,
  ]);

  const canManage = (task) => canManageTask(user, task);

  const tasks = tasksState.tasks;
  const totalTasks = tasks.length;
  const totalPages = Math.ceil(totalTasks / PAGE_SIZE);
  const safePage = Math.min(page, Math.max(totalPages, 1));
  const pageItems = useMemo(
    () => tasks.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [tasks, safePage],
  );
  const projectCount = projectsState.projects.length;

  const updateFilter = (patch) => {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
  };

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    updateFilter({ search: searchInput.trim() });
  };

  const handleReset = () => {
    setSearchInput('');
    setFilters(DEFAULT_FILTERS);
    setPage(1);
  };

  const handleRefresh = () => {
    setStatusError('');
    setRefreshKey((key) => key + 1);
  };

  const handleRetryTasks = () => {
    setStatusError('');
    setTasksReloadKey((key) => key + 1);
  };

  const handleDraftChange = (taskId, value) => {
    setStatusDrafts((current) => ({ ...current, [taskId]: value }));
  };

  const handleStatusSave = async (task) => {
    if (savingId) return;
    const nextStatus = statusDrafts[task.id] ?? task.status;
    setStatusError('');
    setNotice('');
    setSavingId(task.id);
    try {
      // Only the status field is sent. This is required for TEAM_MEMBER updates.
      const updated = await updateTask(task.id, { status: nextStatus });
      setTasksState((current) => ({
        ...current,
        tasks: current.tasks.map((item) =>
          item.id === task.id
            ? { ...item, ...updated, project: updated.project ?? item.project }
            : item,
        ),
      }));
      setStatusDrafts((current) => ({ ...current, [task.id]: updated.status }));
      setNotice(`Status for "${task.title}" was updated.`);
    } catch (error) {
      const field = Array.isArray(error.errors)
        ? error.errors.find((item) => item.path === 'status')
        : null;
      setStatusError(field?.message || error.message || 'Could not update the task status.');
    } finally {
      setSavingId('');
    }
  };

  const hasActiveFilters = Boolean(filters.search || filters.status || filters.priority);

  const header = (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">My Tasks</h1>
        <p className="mt-2 text-sm text-slate-600">
          Tasks assigned to you in projects you can access.
        </p>
      </div>
      <button
        type="button"
        onClick={handleRefresh}
        className={`inline-flex items-center gap-2 ${secondaryButtonClass}`}
      >
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
        Refresh
      </button>
    </div>
  );

  if (projectsState.status === 'loading' && projectCount === 0) {
    return (
      <section className="space-y-6">
        {header}
        <div
          role="status"
          className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-600"
        >
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          Loading your tasks...
        </div>
      </section>
    );
  }

  if (projectsState.status === 'error') {
    return (
      <section className="space-y-6">
        {header}
        <div className="space-y-3">
          <Alert>
            <p>{projectsState.error}</p>
          </Alert>
          <button type="button" onClick={handleRefresh} className={secondaryButtonClass}>
            Retry
          </button>
        </div>
      </section>
    );
  }

  const failedProjectCount = tasksState.failedProjects.length;
  const loadedProjectCount = projectCount - failedProjectCount;

  return (
    <section className="space-y-6">
      {header}

      {projectsState.total > MAX_PROJECTS_LOADED && (
        <p role="note" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Only the first {MAX_PROJECTS_LOADED} projects are loaded. Your task list may be incomplete.
        </p>
      )}

      {notice && (
        <Alert tone="success">
          <p>{notice}</p>
        </Alert>
      )}

      <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
        <form onSubmit={handleSearchSubmit} role="search" className="sm:col-span-2 lg:col-span-4">
          <label htmlFor="my-task-search" className="block text-sm font-medium text-slate-700">
            Search tasks
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="my-task-search"
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search by title"
              className={inputClass}
            />
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              Search
            </button>
          </div>
        </form>

        <div>
          <label htmlFor="my-task-status" className="block text-sm font-medium text-slate-700">
            Status
          </label>
          <select
            id="my-task-status"
            value={filters.status}
            onChange={(event) => updateFilter({ status: event.target.value })}
            className={`mt-1 ${inputClass}`}
          >
            <option value="">All statuses</option>
            {TASK_STATUSES.map((status) => (
              <option key={status} value={status}>
                {taskStatusLabel(status)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="my-task-priority" className="block text-sm font-medium text-slate-700">
            Priority
          </label>
          <select
            id="my-task-priority"
            value={filters.priority}
            onChange={(event) => updateFilter({ priority: event.target.value })}
            className={`mt-1 ${inputClass}`}
          >
            <option value="">All priorities</option>
            {TASK_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {taskPriorityLabel(priority)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="my-task-sort" className="block text-sm font-medium text-slate-700">
            Sort by
          </label>
          <select
            id="my-task-sort"
            value={filters.sortBy}
            onChange={(event) => updateFilter({ sortBy: event.target.value })}
            className={`mt-1 ${inputClass}`}
          >
            {TASK_SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="my-task-order" className="block text-sm font-medium text-slate-700">
            Sort order
          </label>
          <select
            id="my-task-order"
            value={filters.sortOrder}
            onChange={(event) => updateFilter({ sortOrder: event.target.value })}
            className={`mt-1 ${inputClass}`}
          >
            {SORT_ORDER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        {hasActiveFilters && (
          <div className="sm:col-span-2 lg:col-span-4">
            <button
              type="button"
              onClick={handleReset}
              className="text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
            >
              Clear task filters
            </button>
          </div>
        )}
      </div>

      {tasksState.status === 'loading' && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-600"
        >
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          Loading your tasks...
        </div>
      )}

      {tasksState.status === 'error' && (
        <div className="space-y-3">
          <Alert>
            <p>{tasksState.error}</p>
          </Alert>
          <button type="button" onClick={handleRetryTasks} className={secondaryButtonClass}>
            Retry
          </button>
        </div>
      )}

      {tasksState.status === 'ready' && (
        <>
          {failedProjectCount > 0 && (
            <p role="note" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              Some projects could not be loaded: {failedProjectCount} of {projectCount}. The task
              list may be incomplete.
            </p>
          )}

          {tasksState.truncated && (
            <p role="note" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              Some projects have more than {MAX_TASKS_PER_PROJECT} matching tasks. Only the first{' '}
              {MAX_TASKS_PER_PROJECT} tasks from each project are loaded.
            </p>
          )}

          {statusError && (
            <Alert>
              <p>{statusError}</p>
            </Alert>
          )}

          {totalTasks === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <h2 className="text-base font-semibold text-slate-900">
                {hasActiveFilters ? 'No tasks found' : 'No tasks assigned to you'}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {hasActiveFilters
                  ? 'Try different search or filter values.'
                  : 'Tasks assigned to you will appear here.'}
              </p>
            </div>
          )}

          {totalTasks > 0 && (
            <>
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-medium">
                        Title
                      </th>
                      <th scope="col" className="px-4 py-3 font-medium">
                        Project
                      </th>
                      <th scope="col" className="px-4 py-3 font-medium">
                        Description
                      </th>
                      <th scope="col" className="px-4 py-3 font-medium">
                        Status
                      </th>
                      <th scope="col" className="px-4 py-3 font-medium">
                        Priority
                      </th>
                      <th scope="col" className="px-4 py-3 font-medium">
                        Due date
                      </th>
                      <th scope="col" className="px-4 py-3 font-medium">
                        Created
                      </th>
                      <th scope="col" className="px-4 py-3 font-medium">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pageItems.map((task) => {
                      const editableStatus = canUpdateTaskStatus(user, task);
                      const draft = statusDrafts[task.id] ?? task.status;
                      const isSaving = savingId === task.id;
                      return (
                        <tr key={task.id}>
                          <td className="px-4 py-3 font-medium">
                            <Link
                              to={`/tasks/${task.id}`}
                              className="text-indigo-600 hover:text-indigo-700 hover:underline"
                            >
                              {task.title}
                            </Link>
                          </td>
                          <td className="px-4 py-3">
                            <Link
                              to={`/projects/${task.projectId}`}
                              className="text-indigo-600 hover:text-indigo-700 hover:underline"
                            >
                              {task.project?.name ?? 'Unknown project'}
                            </Link>
                          </td>
                          <td className="max-w-xs px-4 py-3 text-slate-600">
                            <span className="line-clamp-2">{task.description || '—'}</span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="space-y-2">
                              <TaskStatusBadge status={task.status} />
                              {editableStatus && (
                                <div className="flex flex-wrap items-center gap-2">
                                  <select
                                    aria-label={`Status for ${task.title}`}
                                    value={draft}
                                    onChange={(event) =>
                                      handleDraftChange(task.id, event.target.value)
                                    }
                                    disabled={isSaving}
                                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 disabled:cursor-not-allowed disabled:bg-slate-50"
                                  >
                                    {TASK_STATUSES.map((status) => (
                                      <option key={status} value={status}>
                                        {taskStatusLabel(status)}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => handleStatusSave(task)}
                                    disabled={Boolean(savingId)}
                                    aria-label={`Save status for ${task.title}`}
                                    className="rounded-md bg-indigo-600 px-2 py-1 text-xs font-medium text-white transition hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
                                  >
                                    {isSaving ? 'Saving...' : 'Save'}
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <TaskPriorityBadge priority={task.priority} />
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                            {formatDate(task.dueDate)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                            {formatDate(task.createdAt)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1">
                              <Link to={`/tasks/${task.id}`} className={actionLinkClass}>
                                View
                              </Link>
                              {canManage(task) && (
                                <Link to={`/tasks/${task.id}/edit`} className={actionLinkClass}>
                                  Edit
                                </Link>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
                <p>
                  Showing {pageItems.length} of {totalTasks} tasks
                </p>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setPage(Math.max(safePage - 1, 1))}
                    disabled={safePage <= 1}
                    className={secondaryButtonClass}
                  >
                    Previous
                  </button>
                  <span>
                    Page {safePage} of {Math.max(totalPages, 1)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPage(Math.min(safePage + 1, totalPages))}
                    disabled={safePage >= totalPages}
                    className={secondaryButtonClass}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
