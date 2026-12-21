import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Plus, RefreshCw, Search } from 'lucide-react';
import { deleteTask, listTasks } from '../api/tasks.js';
import { getProject } from '../api/projects.js';
import Alert from '../components/Alert.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import TaskPriorityBadge from '../components/TaskPriorityBadge.jsx';
import TaskStatusBadge from '../components/TaskStatusBadge.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { formatDate } from '../lib/projects.js';
import {
  TASK_PRIORITIES,
  TASK_SORT_OPTIONS,
  TASK_STATUSES,
  canCreateTask,
  taskPriorityLabel,
  taskStatusLabel,
} from '../lib/tasks.js';
import { SORT_ORDER_OPTIONS, canManageProject } from '../lib/projects.js';

const PAGE_SIZE = 10;
const DEFAULT_FILTERS = {
  page: 1,
  search: '',
  status: '',
  priority: '',
  assignedToId: '',
  sortBy: 'createdAt',
  sortOrder: 'desc',
};

const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 disabled:cursor-not-allowed disabled:bg-slate-50';

const secondaryButtonClass =
  'rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-60';

const actionLinkClass =
  'rounded-md px-2 py-1 text-xs font-medium text-indigo-600 transition hover:bg-indigo-50 hover:text-indigo-700';

/** Task list for one project with search, filters, sorting, pagination and delete. */
export default function TaskListPage() {
  const { projectId } = useParams();
  const { user } = useAuth();
  const location = useLocation();

  const [project, setProject] = useState(null);
  const [projectLoading, setProjectLoading] = useState(true);
  const [projectError, setProjectError] = useState('');

  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [tasks, setTasks] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [notice, setNotice] = useState(location.state?.notice ?? '');

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Load the project for its name, permissions and member list.
  useEffect(() => {
    let active = true;
    setProjectLoading(true);
    setProjectError('');

    getProject(projectId)
      .then((data) => {
        if (!active) return;
        setProject(data.project);
      })
      .catch((err) => {
        if (!active) return;
        setProject(null);
        setProjectError(err.message || 'Could not load the project.');
      })
      .finally(() => {
        if (active) setProjectLoading(false);
      });

    return () => {
      active = false;
    };
  }, [projectId, refreshKey]);

  // Load tasks with backend pagination, search, filters and sorting.
  // Wait for the project load, so a missing project does not call the task API.
  const projectReady = Boolean(project && project.id === projectId);
  useEffect(() => {
    if (!projectReady) return undefined;
    let active = true;
    setLoading(true);
    setError('');

    const params = {
      page: filters.page,
      limit: PAGE_SIZE,
      sortBy: filters.sortBy,
      sortOrder: filters.sortOrder,
    };
    if (filters.search) params.search = filters.search;
    if (filters.status) params.status = filters.status;
    if (filters.priority) params.priority = filters.priority;
    if (filters.assignedToId) params.assignedToId = filters.assignedToId;

    listTasks(projectId, params)
      .then((data) => {
        if (!active) return;
        setTasks(data.tasks ?? []);
        setPagination(
          data.pagination ?? { page: filters.page, limit: PAGE_SIZE, total: 0, totalPages: 0 },
        );
      })
      .catch((err) => {
        if (!active) return;
        setTasks([]);
        setError(err.message || 'Could not load tasks.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [projectId, projectReady, filters, refreshKey]);

  const canManage = canManageProject(user, project);
  const canCreate = canCreateTask(user, project);

  const assigneeOptions = useMemo(
    () =>
      (project?.members ?? [])
        .map((membership) => membership.user)
        .filter((candidate) => candidate && candidate.isActive),
    [project],
  );

  const updateFilter = (patch) => {
    setFilters((current) => ({ ...current, page: 1, ...patch }));
  };

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    updateFilter({ search: searchInput.trim() });
  };

  const handleReset = () => {
    setSearchInput('');
    setFilters(DEFAULT_FILTERS);
  };

  const openDelete = (task) => {
    setDeleteError('');
    setDeleteTarget(task);
  };

  const closeDelete = () => {
    if (deleting) return;
    setDeleteTarget(null);
    setDeleteError('');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    const target = deleteTarget;
    setDeleting(true);
    setDeleteError('');
    try {
      await deleteTask(target.id);
      setDeleteTarget(null);
      setNotice(`Task "${target.title}" was deleted.`);
      if (tasks.length === 1 && filters.page > 1) {
        setFilters((current) => ({ ...current, page: current.page - 1 }));
      } else {
        setRefreshKey((key) => key + 1);
      }
    } catch (err) {
      setDeleteError(err.message || 'Could not delete the task.');
    } finally {
      setDeleting(false);
    }
  };

  const hasActiveFilters = Boolean(
    filters.search || filters.status || filters.priority || filters.assignedToId,
  );

  if (projectLoading && !project) {
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-600"
      >
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        Loading project...
      </div>
    );
  }

  if (projectError || !project) {
    return (
      <section className="space-y-4">
        <Link
          to="/projects"
          className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to projects
        </Link>
        <Alert>
          <p>{projectError || 'Project not found.'}</p>
        </Alert>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div>
        <Link
          to={`/projects/${project.id}`}
          className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to project
        </Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Tasks
            </h1>
            <p className="mt-2 text-sm text-slate-600">Project: {project.name}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRefreshKey((key) => key + 1)}
              className={`inline-flex items-center gap-2 ${secondaryButtonClass}`}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh
            </button>
            {canCreate && (
              <Link
                to={`/projects/${project.id}/tasks/new`}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                New task
              </Link>
            )}
          </div>
        </div>
      </div>

      {notice && (
        <Alert tone="success">
          <p>{notice}</p>
        </Alert>
      )}

      <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
        <form onSubmit={handleSearchSubmit} role="search" className="sm:col-span-2 lg:col-span-4">
          <label htmlFor="task-search" className="block text-sm font-medium text-slate-700">
            Search tasks
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="task-search"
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
          <label htmlFor="task-status" className="block text-sm font-medium text-slate-700">
            Status
          </label>
          <select
            id="task-status"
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
          <label htmlFor="task-priority" className="block text-sm font-medium text-slate-700">
            Priority
          </label>
          <select
            id="task-priority"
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
          <label htmlFor="task-assignee" className="block text-sm font-medium text-slate-700">
            Assignee
          </label>
          <select
            id="task-assignee"
            value={filters.assignedToId}
            onChange={(event) => updateFilter({ assignedToId: event.target.value })}
            className={`mt-1 ${inputClass}`}
          >
            <option value="">All assignees</option>
            {assigneeOptions.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="task-sort" className="block text-sm font-medium text-slate-700">
            Sort by
          </label>
          <select
            id="task-sort"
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
          <label htmlFor="task-order" className="block text-sm font-medium text-slate-700">
            Sort order
          </label>
          <select
            id="task-order"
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

      {loading && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-600"
        >
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          Loading tasks...
        </div>
      )}

      {!loading && error && (
        <div className="space-y-3">
          <Alert>
            <p>{error}</p>
          </Alert>
          <button
            type="button"
            onClick={() => setRefreshKey((key) => key + 1)}
            className={secondaryButtonClass}
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && tasks.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <h2 className="text-base font-semibold text-slate-900">No tasks found</h2>
          <p className="mt-1 text-sm text-slate-600">
            {hasActiveFilters
              ? 'Try different search or filter values.'
              : canCreate
                ? 'Create the first task for this project.'
                : 'This project has no tasks yet.'}
          </p>
        </div>
      )}

      {!loading && !error && tasks.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Title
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
                  Assignee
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
              {tasks.map((task) => (
                <tr key={task.id}>
                  <td className="px-4 py-3 font-medium">
                    <Link
                      to={`/tasks/${task.id}`}
                      className="text-indigo-600 hover:text-indigo-700 hover:underline"
                    >
                      {task.title}
                    </Link>
                  </td>
                  <td className="max-w-xs px-4 py-3 text-slate-600">
                    <span className="line-clamp-2">{task.description || '—'}</span>
                  </td>
                  <td className="px-4 py-3">
                    <TaskStatusBadge status={task.status} />
                  </td>
                  <td className="px-4 py-3">
                    <TaskPriorityBadge priority={task.priority} />
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    <p>{task.assignee?.name ?? 'Unassigned'}</p>
                    {task.assignee?.email && (
                      <p className="text-xs text-slate-500">{task.assignee.email}</p>
                    )}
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
                      {canManage && (
                        <>
                          <Link to={`/tasks/${task.id}/edit`} className={actionLinkClass}>
                            Edit
                          </Link>
                          <button
                            type="button"
                            onClick={() => openDelete(task)}
                            className="rounded-md px-2 py-1 text-xs font-medium text-red-700 transition hover:bg-red-50"
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && !error && tasks.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
          <p>
            Showing {tasks.length} of {pagination.total} tasks
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))}
              disabled={pagination.page <= 1}
              className={secondaryButtonClass}
            >
              Previous
            </button>
            <span>
              Page {pagination.page} of {Math.max(pagination.totalPages, 1)}
            </span>
            <button
              type="button"
              onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}
              disabled={pagination.page >= pagination.totalPages}
              className={secondaryButtonClass}
            >
              Next
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete task"
        message={deleteTarget ? `Delete "${deleteTarget.title}"? This cannot be undone.` : ''}
        confirmLabel="Delete task"
        loading={deleting}
        error={deleteError}
        onConfirm={handleConfirmDelete}
        onCancel={closeDelete}
      />
    </section>
  );
}
