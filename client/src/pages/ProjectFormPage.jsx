import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { createProject, getProject, updateProject } from '../api/projects.js';
import { listUsers } from '../api/users.js';
import Alert from '../components/Alert.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import {
  PROJECT_STATUSES,
  buildProjectPayload,
  canManageProject,
  statusLabel,
  toDateInputValue,
  validateProjectForm,
} from '../lib/projects.js';

const FIELD_NAMES = ['name', 'description', 'status', 'startDate', 'endDate', 'managerId'];

const inputClass = (hasError) =>
  `mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:ring-2 disabled:cursor-not-allowed disabled:bg-slate-50 ${
    hasError
      ? 'border-red-400 focus:border-red-500 focus:ring-red-200'
      : 'border-slate-300 focus:border-indigo-500 focus:ring-indigo-200'
  }`;

/**
 * Shared create and edit form.
 * /projects/new creates a project. /projects/:id/edit updates a project.
 */
export default function ProjectFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user.role === 'ADMIN';

  const [values, setValues] = useState(() => ({
    name: '',
    description: '',
    status: 'PLANNING',
    startDate: '',
    endDate: '',
    managerId: isAdmin ? user.id : '',
  }));
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [saving, setSaving] = useState(false);

  const [project, setProject] = useState(null);
  const [loadingProject, setLoadingProject] = useState(isEdit);
  const [loadError, setLoadError] = useState('');
  const [forbidden, setForbidden] = useState(false);

  const [users, setUsers] = useState([]);
  const [usersError, setUsersError] = useState('');

  // Edit mode: load the project and check UI permission.
  useEffect(() => {
    if (!isEdit) return undefined;
    let active = true;
    setLoadingProject(true);
    setLoadError('');
    setForbidden(false);

    getProject(id)
      .then((data) => {
        if (!active) return;
        const loaded = data.project;
        if (!canManageProject(user, loaded)) {
          setForbidden(true);
          return;
        }
        setProject(loaded);
        setValues({
          name: loaded.name ?? '',
          description: loaded.description ?? '',
          status: loaded.status ?? 'PLANNING',
          startDate: toDateInputValue(loaded.startDate),
          endDate: toDateInputValue(loaded.endDate),
          managerId: loaded.managerId ?? '',
        });
      })
      .catch((error) => {
        if (active) setLoadError(error.message || 'Could not load the project.');
      })
      .finally(() => {
        if (active) setLoadingProject(false);
      });

    return () => {
      active = false;
    };
  }, [id, isEdit, user]);

  // Admins choose the manager from the user list.
  useEffect(() => {
    if (!isAdmin) return undefined;
    let active = true;
    listUsers({ page: 1, limit: 100 })
      .then((data) => {
        if (active) setUsers(data.users ?? []);
      })
      .catch((error) => {
        if (active) setUsersError(error.message || 'Could not load users.');
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  const managerOptions = useMemo(() => {
    const activeUsers = users.filter((candidate) => candidate.isActive);
    if (values.managerId && !activeUsers.some((candidate) => candidate.id === values.managerId)) {
      const fallback = [project?.manager, user].find(
        (candidate) => candidate && candidate.id === values.managerId,
      );
      if (fallback) activeUsers.unshift(fallback);
    }
    return activeUsers;
  }, [users, values.managerId, project, user]);

  const updateField = (field) => (event) => {
    const { value } = event.target;
    setValues((current) => ({ ...current, [field]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;

    setApiError('');
    const nextErrors = validateProjectForm(values, { requireManagerId: isAdmin });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const payload = buildProjectPayload(values, { includeManagerId: isAdmin });
    setSaving(true);
    try {
      if (isEdit) {
        const updated = await updateProject(id, payload);
        navigate(`/projects/${updated.id}`, {
          replace: true,
          state: { notice: 'Project updated successfully.' },
        });
      } else {
        const created = await createProject(payload);
        navigate(`/projects/${created.id}`, {
          replace: true,
          state: { notice: 'Project created successfully.' },
        });
      }
    } catch (error) {
      const fieldErrors = {};
      if (Array.isArray(error.errors)) {
        for (const item of error.errors) {
          if (item?.path && FIELD_NAMES.includes(item.path)) {
            fieldErrors[item.path] = item.message;
          }
        }
      }
      setErrors(fieldErrors);
      setApiError(error.message || 'Could not save the project. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (isEdit && loadingProject) {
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

  if (isEdit && loadError) {
    return (
      <section className="mx-auto max-w-2xl space-y-4">
        <Link
          to="/projects"
          className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to projects
        </Link>
        <Alert>
          <p>{loadError}</p>
        </Alert>
      </section>
    );
  }

  if (isEdit && forbidden) {
    return (
      <section className="mx-auto max-w-2xl space-y-4">
        <Link
          to={`/projects/${id}`}
          className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to project
        </Link>
        <Alert>
          <p>You do not have permission to edit this project.</p>
        </Alert>
      </section>
    );
  }

  const cancelTo = isEdit ? `/projects/${id}` : '/projects';

  return (
    <section className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link
          to={cancelTo}
          className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {isEdit ? 'Back to project' : 'Back to projects'}
        </Link>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          {isEdit ? 'Edit project' : 'New project'}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {isAdmin
            ? 'Set the project details and choose the project manager.'
            : 'You are the project manager of this project.'}
        </p>
      </div>

      {apiError && (
        <Alert>
          <p>{apiError}</p>
        </Alert>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div>
          <label htmlFor="name" className="block text-sm font-medium text-slate-700">
            Project name
          </label>
          <input
            id="name"
            name="name"
            type="text"
            value={values.name}
            onChange={updateField('name')}
            disabled={saving}
            aria-invalid={errors.name ? 'true' : undefined}
            aria-describedby={errors.name ? 'name-error' : undefined}
            className={inputClass(Boolean(errors.name))}
          />
          {errors.name && (
            <p id="name-error" className="mt-1 text-xs text-red-700">
              {errors.name}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="description" className="block text-sm font-medium text-slate-700">
            Description
          </label>
          <textarea
            id="description"
            name="description"
            rows={4}
            value={values.description}
            onChange={updateField('description')}
            disabled={saving}
            aria-invalid={errors.description ? 'true' : undefined}
            aria-describedby={errors.description ? 'description-error' : undefined}
            className={inputClass(Boolean(errors.description))}
          />
          {errors.description && (
            <p id="description-error" className="mt-1 text-xs text-red-700">
              {errors.description}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="status" className="block text-sm font-medium text-slate-700">
            Status
          </label>
          <select
            id="status"
            name="status"
            value={values.status}
            onChange={updateField('status')}
            disabled={saving}
            aria-invalid={errors.status ? 'true' : undefined}
            aria-describedby={errors.status ? 'status-error' : undefined}
            className={inputClass(Boolean(errors.status))}
          >
            {PROJECT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {statusLabel(status)}
              </option>
            ))}
          </select>
          {errors.status && (
            <p id="status-error" className="mt-1 text-xs text-red-700">
              {errors.status}
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="startDate" className="block text-sm font-medium text-slate-700">
              Start date
            </label>
            <input
              id="startDate"
              name="startDate"
              type="date"
              value={values.startDate}
              onChange={updateField('startDate')}
              disabled={saving}
              aria-invalid={errors.startDate ? 'true' : undefined}
              aria-describedby={errors.startDate ? 'startDate-error' : undefined}
              className={inputClass(Boolean(errors.startDate))}
            />
            {errors.startDate && (
              <p id="startDate-error" className="mt-1 text-xs text-red-700">
                {errors.startDate}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="endDate" className="block text-sm font-medium text-slate-700">
              End date
            </label>
            <input
              id="endDate"
              name="endDate"
              type="date"
              value={values.endDate}
              onChange={updateField('endDate')}
              disabled={saving}
              aria-invalid={errors.endDate ? 'true' : undefined}
              aria-describedby={errors.endDate ? 'endDate-error' : undefined}
              className={inputClass(Boolean(errors.endDate))}
            />
            {errors.endDate && (
              <p id="endDate-error" className="mt-1 text-xs text-red-700">
                {errors.endDate}
              </p>
            )}
          </div>
        </div>

        {isAdmin && (
          <div>
            <label htmlFor="managerId" className="block text-sm font-medium text-slate-700">
              Project manager
            </label>
            <select
              id="managerId"
              name="managerId"
              value={values.managerId}
              onChange={updateField('managerId')}
              disabled={saving || (isEdit && !project)}
              aria-invalid={errors.managerId ? 'true' : undefined}
              aria-describedby={errors.managerId ? 'managerId-error' : undefined}
              className={inputClass(Boolean(errors.managerId))}
            >
              <option value="">Select a manager</option>
              {managerOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name} ({option.email})
                </option>
              ))}
            </select>
            {usersError && <p className="mt-1 text-xs text-amber-700">{usersError}</p>}
            {errors.managerId && (
              <p id="managerId-error" className="mt-1 text-xs text-red-700">
                {errors.managerId}
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <Link
            to={cancelTo}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {saving
              ? isEdit
                ? 'Saving...'
                : 'Creating...'
              : isEdit
                ? 'Save changes'
                : 'Create project'}
          </button>
        </div>
      </form>
    </section>
  );
}
