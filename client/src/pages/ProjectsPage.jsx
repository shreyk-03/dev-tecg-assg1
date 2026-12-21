import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Loader2, Plus, Search } from 'lucide-react';
import { deleteProject, listProjects } from '../api/projects.js';
import Alert from '../components/Alert.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ProjectStatusBadge from '../components/ProjectStatusBadge.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import {
  PROJECT_SORT_OPTIONS,
  PROJECT_STATUSES,
  SORT_ORDER_OPTIONS,
  canCreateProject,
  canManageProject,
  formatDate,
  statusLabel,
} from '../lib/projects.js';

const PAGE_SIZE = 10;
const DEFAULT_FILTERS = {
  page: 1,
  search: '',
  status: '',
  sortBy: 'createdAt',
  sortOrder: 'desc',
};

const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 disabled:cursor-not-allowed disabled:bg-slate-50';

const secondaryButtonClass =
  'rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-60';

const actionLinkClass =
  'rounded-md px-2 py-1 text-xs font-medium text-indigo-600 transition hover:bg-indigo-50 hover:text-indigo-700';

/** Project list with search, status filter, sorting, pagination and delete. */
export default function ProjectsPage() {
  const { user } = useAuth();
  const location = useLocation();
  const canCreate = canCreateProject(user);

  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [projects, setProjects] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState(location.state?.notice ?? '');

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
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

    listProjects(params)
      .then((data) => {
        if (!active) return;
        setProjects(data.projects ?? []);
        setPagination(
          data.pagination ?? { page: filters.page, limit: PAGE_SIZE, total: 0, totalPages: 0 },
        );
      })
      .catch((err) => {
        if (!active) return;
        setProjects([]);
        setError(err.message || 'Could not load projects.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [filters, reloadKey]);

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

  const openDelete = (project) => {
    setDeleteError('');
    setDeleteTarget(project);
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
      await deleteProject(target.id);
      setDeleteTarget(null);
      setNotice(`Project "${target.name}" was deleted.`);
      if (projects.length === 1 && filters.page > 1) {
        setFilters((current) => ({ ...current, page: current.page - 1 }));
      } else {
        setReloadKey((key) => key + 1);
      }
    } catch (err) {
      setDeleteError(err.message || 'Could not delete the project.');
    } finally {
      setDeleting(false);
    }
  };

  const hasActiveFilters = Boolean(filters.search || filters.status);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Projects
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Projects you can access. The list depends on your role and membership.
          </p>
        </div>
        {canCreate && (
          <Link
            to="/projects/new"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New project
          </Link>
        )}
      </div>

      {notice && (
        <Alert tone="success">
          <p>{notice}</p>
        </Alert>
      )}

      <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5">
        <form onSubmit={handleSearchSubmit} role="search" className="sm:col-span-2">
          <label htmlFor="project-search" className="block text-sm font-medium text-slate-700">
            Search projects
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="project-search"
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search by name"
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
          <label htmlFor="project-status" className="block text-sm font-medium text-slate-700">
            Status
          </label>
          <select
            id="project-status"
            value={filters.status}
            onChange={(event) => updateFilter({ status: event.target.value })}
            className={`mt-1 ${inputClass}`}
          >
            <option value="">All statuses</option>
            {PROJECT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {statusLabel(status)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="project-sort" className="block text-sm font-medium text-slate-700">
            Sort by
          </label>
          <select
            id="project-sort"
            value={filters.sortBy}
            onChange={(event) => updateFilter({ sortBy: event.target.value })}
            className={`mt-1 ${inputClass}`}
          >
            {PROJECT_SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="project-order" className="block text-sm font-medium text-slate-700">
            Sort order
          </label>
          <select
            id="project-order"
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
          <div className="sm:col-span-2 lg:col-span-5">
            <button
              type="button"
              onClick={handleReset}
              className="text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
            >
              Clear search and status filter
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
          Loading projects...
        </div>
      )}

      {!loading && error && (
        <div className="space-y-3">
          <Alert>
            <p>{error}</p>
          </Alert>
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            className={secondaryButtonClass}
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && projects.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <h2 className="text-base font-semibold text-slate-900">No projects found</h2>
          <p className="mt-1 text-sm text-slate-600">
            {hasActiveFilters
              ? 'Try a different search or status filter.'
              : canCreate
                ? 'Create your first project to get started.'
                : 'You are not a member of any project yet.'}
          </p>
        </div>
      )}

      {!loading && !error && projects.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Name
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Description
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Manager
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Start date
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  End date
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {projects.map((project) => (
                <tr key={project.id}>
                  <td className="px-4 py-3 font-medium">
                    <Link
                      to={`/projects/${project.id}`}
                      className="text-indigo-600 hover:text-indigo-700 hover:underline"
                    >
                      {project.name}
                    </Link>
                  </td>
                  <td className="max-w-xs px-4 py-3 text-slate-600">
                    <span className="line-clamp-2">{project.description || '—'}</span>
                  </td>
                  <td className="px-4 py-3">
                    <ProjectStatusBadge status={project.status} />
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    <p>{project.manager?.name ?? '—'}</p>
                    {project.manager?.email && (
                      <p className="text-xs text-slate-500">{project.manager.email}</p>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                    {formatDate(project.startDate)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                    {formatDate(project.endDate)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1">
                      <Link to={`/projects/${project.id}`} className={actionLinkClass}>
                        View
                      </Link>
                      {canManageProject(user, project) && (
                        <>
                          <Link
                            to={`/projects/${project.id}/edit`}
                            className={actionLinkClass}
                          >
                            Edit
                          </Link>
                          <button
                            type="button"
                            onClick={() => openDelete(project)}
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

      {!loading && !error && projects.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
          <p>
            Showing {projects.length} of {pagination.total} projects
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
        title="Delete project"
        message={
          deleteTarget ? `Delete "${deleteTarget.name}"? This cannot be undone.` : ''
        }
        confirmLabel="Delete project"
        loading={deleting}
        error={deleteError}
        onConfirm={handleConfirmDelete}
        onCancel={closeDelete}
      />
    </section>
  );
}
