import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { createTask, getTask, updateTask } from '../api/tasks.js';
import { getProject } from '../api/projects.js';
import Alert from '../components/Alert.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { canManageProject } from '../lib/projects.js';
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  buildTaskPayload,
  canManageTask,
  taskPriorityLabel,
  taskStatusLabel,
  toDateInputValue,
  validateTaskForm,
} from '../lib/tasks.js';

const FIELD_NAMES = [
  'title',
  'description',
  'status',
  'priority',
  'assignedToId',
  'dueDate',
];

const inputClass = (hasError) =>
  `mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:ring-2 disabled:cursor-not-allowed disabled:bg-slate-50 ${
    hasError
      ? 'border-red-400 focus:border-red-500 focus:ring-red-200'
      : 'border-slate-300 focus:border-indigo-500 focus:ring-indigo-200'
  }`;

/**
 * Shared create and edit task form.
 * /projects/:projectId/tasks/new creates a task.
 * /tasks/:id/edit updates a task.
 */
export default function TaskFormPage() {
  const { projectId, id } = useParams();
  const isEdit = Boolean(id);
  const { user } = useAuth();
  const navigate = useNavigate();

  const [values, setValues] = useState({
    title: '',
    description: '',
    status: 'TODO',
    priority: 'MEDIUM',
    assignedToId: '',
    dueDate: '',
  });
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [saving, setSaving] = useState(false);

  const [project, setProject] = useState(null);
  const [task, setTask] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [forbidden, setForbidden] = useState(false);
  const [backTo, setBackTo] = useState(isEdit ? '/projects' : `/projects/${projectId}/tasks`);

  // Load the task (edit mode) and its project for the member list.
  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    setForbidden(false);

    async function load() {
      if (isEdit) {
        const loadedTask = await getTask(id);
        if (!active) return;
        if (!canManageTask(user, loadedTask)) {
          setForbidden(true);
          setBackTo(`/tasks/${id}`);
          return;
        }
        setTask(loadedTask);
        setBackTo(`/tasks/${loadedTask.id}`);

        const data = await getProject(loadedTask.projectId);
        if (!active) return;
        setProject(data.project);
        setValues({
          title: loadedTask.title ?? '',
          description: loadedTask.description ?? '',
          status: loadedTask.status ?? 'TODO',
          priority: loadedTask.priority ?? 'MEDIUM',
          assignedToId: loadedTask.assignedToId ?? '',
          dueDate: toDateInputValue(loadedTask.dueDate),
        });
      } else {
        const data = await getProject(projectId);
        if (!active) return;
        if (!canManageProject(user, data.project)) {
          setForbidden(true);
          setBackTo(`/projects/${projectId}`);
          return;
        }
        setProject(data.project);
      }
    }

    load()
      .catch((error) => {
        if (active) setLoadError(error.message || 'Could not load the form data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, isEdit, projectId, user]);

  const assigneeOptions = useMemo(() => {
    const options = (project?.members ?? [])
      .map((membership) => membership.user)
      .filter((candidate) => candidate && candidate.isActive);
    if (task?.assignee && !options.some((candidate) => candidate.id === task.assignee.id)) {
      options.unshift(task.assignee);
    }
    return options;
  }, [project, task]);

  const eligibleAssigneeIds = useMemo(
    () => assigneeOptions.map((candidate) => candidate.id),
    [assigneeOptions],
  );

  const updateField = (field) => (event) => {
    const { value } = event.target;
    setValues((current) => ({ ...current, [field]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;

    setApiError('');
    const nextErrors = validateTaskForm(values, { eligibleAssigneeIds });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const payload = buildTaskPayload(values);
    setSaving(true);
    try {
      if (isEdit) {
        const updated = await updateTask(id, payload);
        navigate(`/tasks/${updated.id}`, {
          replace: true,
          state: { notice: 'Task updated successfully.' },
        });
      } else {
        const created = await createTask(projectId, payload);
        navigate(`/tasks/${created.id}`, {
          replace: true,
          state: { notice: 'Task created successfully.' },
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
      setApiError(error.message || 'Could not save the task. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-600"
      >
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        Loading task form...
      </div>
    );
  }

  if (loadError) {
    return (
      <section className="mx-auto max-w-2xl space-y-4">
        <Link
          to={backTo}
          className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back
        </Link>
        <Alert>
          <p>{loadError}</p>
        </Alert>
      </section>
    );
  }

  if (forbidden) {
    return (
      <section className="mx-auto max-w-2xl space-y-4">
        <Link
          to={backTo}
          className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back
        </Link>
        <Alert>
          <p>
            {isEdit
              ? 'You do not have permission to edit this task.'
              : 'You do not have permission to create tasks in this project.'}
          </p>
        </Alert>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link
          to={backTo}
          className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {isEdit ? 'Back to task' : 'Back to project tasks'}
        </Link>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          {isEdit ? 'Edit task' : 'New task'}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {project ? `Project: ${project.name}` : 'Set the task details.'}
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
          <label htmlFor="title" className="block text-sm font-medium text-slate-700">
            Task title
          </label>
          <input
            id="title"
            name="title"
            type="text"
            value={values.title}
            onChange={updateField('title')}
            disabled={saving}
            aria-invalid={errors.title ? 'true' : undefined}
            aria-describedby={errors.title ? 'title-error' : undefined}
            className={inputClass(Boolean(errors.title))}
          />
          {errors.title && (
            <p id="title-error" className="mt-1 text-xs text-red-700">
              {errors.title}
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

        <div className="grid gap-4 sm:grid-cols-2">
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
              {TASK_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {taskStatusLabel(status)}
                </option>
              ))}
            </select>
            {errors.status && (
              <p id="status-error" className="mt-1 text-xs text-red-700">
                {errors.status}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="priority" className="block text-sm font-medium text-slate-700">
              Priority
            </label>
            <select
              id="priority"
              name="priority"
              value={values.priority}
              onChange={updateField('priority')}
              disabled={saving}
              aria-invalid={errors.priority ? 'true' : undefined}
              aria-describedby={errors.priority ? 'priority-error' : undefined}
              className={inputClass(Boolean(errors.priority))}
            >
              {TASK_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {taskPriorityLabel(priority)}
                </option>
              ))}
            </select>
            {errors.priority && (
              <p id="priority-error" className="mt-1 text-xs text-red-700">
                {errors.priority}
              </p>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="assignedToId" className="block text-sm font-medium text-slate-700">
            Assignee
          </label>
          <select
            id="assignedToId"
            name="assignedToId"
            value={values.assignedToId}
            onChange={updateField('assignedToId')}
            disabled={saving}
            aria-invalid={errors.assignedToId ? 'true' : undefined}
            aria-describedby={errors.assignedToId ? 'assignedToId-error' : undefined}
            className={inputClass(Boolean(errors.assignedToId))}
          >
            <option value="">Unassigned</option>
            {assigneeOptions.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.name} ({candidate.email})
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-slate-500">
            Only active members of this project can be assigned.
          </p>
          {errors.assignedToId && (
            <p id="assignedToId-error" className="mt-1 text-xs text-red-700">
              {errors.assignedToId}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="dueDate" className="block text-sm font-medium text-slate-700">
            Due date
          </label>
          <input
            id="dueDate"
            name="dueDate"
            type="date"
            value={values.dueDate}
            onChange={updateField('dueDate')}
            disabled={saving}
            aria-invalid={errors.dueDate ? 'true' : undefined}
            aria-describedby={errors.dueDate ? 'dueDate-error' : undefined}
            className={inputClass(Boolean(errors.dueDate))}
          />
          {errors.dueDate && (
            <p id="dueDate-error" className="mt-1 text-xs text-red-700">
              {errors.dueDate}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <Link
            to={backTo}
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
                : 'Create task'}
          </button>
        </div>
      </form>
    </section>
  );
}
