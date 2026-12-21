import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Pencil, Trash2 } from 'lucide-react';
import { deleteTask, getTask, updateTask, updateTaskAssignee } from '../api/tasks.js';
import { getProject } from '../api/projects.js';
import Alert from '../components/Alert.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import TaskPriorityBadge from '../components/TaskPriorityBadge.jsx';
import TaskStatusBadge from '../components/TaskStatusBadge.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { formatDate } from '../lib/projects.js';
import {
  TASK_STATUSES,
  canManageTask,
  canUpdateTaskStatus,
  taskStatusLabel,
} from '../lib/tasks.js';

const inputClass =
  'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 disabled:cursor-not-allowed disabled:bg-slate-50';

/** Task details with status update, assignment, edit and delete actions. */
export default function TaskDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [task, setTask] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState(location.state?.notice ?? '');

  const [statusValue, setStatusValue] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusError, setStatusError] = useState('');

  const [members, setMembers] = useState([]);
  const [membersError, setMembersError] = useState('');
  const [assigneeValue, setAssigneeValue] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [assignError, setAssignError] = useState('');

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');

    getTask(id)
      .then((data) => {
        if (!active) return;
        setTask(data);
        setStatusValue(data.status);
        setAssigneeValue(data.assignedToId ?? '');
      })
      .catch((error) => {
        if (!active) return;
        setTask(null);
        setLoadError(error.message || 'Could not load the task.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  const canManage = canManageTask(user, task);
  const canUpdateStatus = canUpdateTaskStatus(user, task);
  const taskProjectId = task?.projectId;

  // Only managers and admins need the member list for assignment.
  useEffect(() => {
    if (!taskProjectId || !canManage) return undefined;
    let active = true;
    setMembersError('');
    getProject(taskProjectId)
      .then((data) => {
        if (active) setMembers(data.project?.members ?? []);
      })
      .catch((error) => {
        if (active) {
          setMembers([]);
          setMembersError(error.message || 'Could not load project members.');
        }
      });
    return () => {
      active = false;
    };
  }, [taskProjectId, canManage]);

  const assigneeOptions = useMemo(() => {
    const options = members
      .map((membership) => membership.user)
      .filter((candidate) => candidate && candidate.isActive);
    // Keep the current assignee selectable even if they left the project.
    if (
      task?.assignee &&
      !options.some((candidate) => candidate.id === task.assignee.id)
    ) {
      options.unshift(task.assignee);
    }
    return options;
  }, [members, task]);

  const handleStatusUpdate = async (event) => {
    event.preventDefault();
    if (!task || savingStatus) return;
    setStatusError('');
    setSavingStatus(true);
    try {
      const updated = await updateTask(task.id, { status: statusValue });
      setTask(updated);
      setStatusValue(updated.status);
      setNotice('Task status updated.');
    } catch (error) {
      setStatusError(error.message || 'Could not update the task status.');
    } finally {
      setSavingStatus(false);
    }
  };

  const handleAssign = async (event) => {
    event.preventDefault();
    if (!task || assigning) return;
    setAssignError('');
    setAssigning(true);
    try {
      const updated = await updateTaskAssignee(task.id, assigneeValue || null);
      setTask((current) => ({ ...current, ...updated }));
      setAssigneeValue(updated.assignedToId ?? '');
      setNotice(
        updated.assignee
          ? `Task assigned to ${updated.assignee.name}.`
          : 'Task unassigned.',
      );
    } catch (error) {
      const field = Array.isArray(error.errors)
        ? error.errors.find((item) => item.path === 'assignedToId')
        : null;
      setAssignError(field?.message || error.message || 'Could not update the assignee.');
    } finally {
      setAssigning(false);
    }
  };

  const openDelete = () => {
    setDeleteError('');
    setDeleteOpen(true);
  };

  const closeDelete = () => {
    if (deleting) return;
    setDeleteOpen(false);
    setDeleteError('');
  };

  const handleConfirmDelete = async () => {
    if (!task || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await deleteTask(task.id);
      navigate(`/projects/${task.projectId}/tasks`, {
        replace: true,
        state: { notice: `Task "${task.title}" was deleted.` },
      });
    } catch (error) {
      setDeleteError(error.message || 'Could not delete the task.');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-600"
      >
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        Loading task...
      </div>
    );
  }

  if (loadError || !task) {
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
          <p>{loadError || 'Task not found.'}</p>
        </Alert>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div>
        <Link
          to={`/projects/${task.projectId}/tasks`}
          className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to project tasks
        </Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {task.title}
            </h1>
            <TaskStatusBadge status={task.status} />
            <TaskPriorityBadge priority={task.priority} />
          </div>
          {canManage && (
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/tasks/${task.id}/edit`}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
                Edit task
              </Link>
              <button
                type="button"
                onClick={openDelete}
                className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-700 transition hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete task
              </button>
            </div>
          )}
        </div>
      </div>

      {notice && (
        <Alert tone="success">
          <p>{notice}</p>
        </Alert>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Task details</h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Status
            </dt>
            <dd className="mt-1 text-sm text-slate-900">{taskStatusLabel(task.status)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Priority
            </dt>
            <dd className="mt-1 text-sm text-slate-900">{task.priority}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Due date
            </dt>
            <dd className="mt-1 text-sm text-slate-900">{formatDate(task.dueDate)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Assignee
            </dt>
            <dd className="mt-1 text-sm text-slate-900">
              {task.assignee?.name ?? 'Unassigned'}
            </dd>
            {task.assignee?.email && (
              <dd className="text-xs text-slate-500">{task.assignee.email}</dd>
            )}
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Created by
            </dt>
            <dd className="mt-1 text-sm text-slate-900">
              {task.createdBy?.name ?? '—'}
            </dd>
            {task.createdBy?.email && (
              <dd className="text-xs text-slate-500">{task.createdBy.email}</dd>
            )}
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Created
            </dt>
            <dd className="mt-1 text-sm text-slate-900">{formatDate(task.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Updated
            </dt>
            <dd className="mt-1 text-sm text-slate-900">{formatDate(task.updatedAt)}</dd>
          </div>
        </dl>
        <div className="mt-5 border-t border-slate-100 pt-4">
          <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Description
          </h3>
          <p className="mt-2 whitespace-pre-line text-sm text-slate-700">
            {task.description || 'No description.'}
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Project</h2>
        <p className="mt-3 text-sm text-slate-700">
          <Link
            to={`/projects/${task.project.id}`}
            className="font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
          >
            {task.project.name}
          </Link>
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Project status: {task.project.status}
        </p>
      </section>

      {(canUpdateStatus || canManage) && (
        <section className="grid gap-6 lg:grid-cols-2">
          {canUpdateStatus && (
            <form
              onSubmit={handleStatusUpdate}
              noValidate
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <h2 className="text-base font-semibold text-slate-900">Update status</h2>
              {statusError && (
                <Alert>
                  <p>{statusError}</p>
                </Alert>
              )}
              <div>
                <label htmlFor="task-status-update" className="block text-sm font-medium text-slate-700">
                  Status
                </label>
                <select
                  id="task-status-update"
                  value={statusValue}
                  onChange={(event) => setStatusValue(event.target.value)}
                  disabled={savingStatus}
                  className={inputClass}
                >
                  {TASK_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {taskStatusLabel(status)}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={savingStatus || statusValue === task.status}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {savingStatus && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {savingStatus ? 'Saving...' : 'Update status'}
              </button>
            </form>
          )}

          {canManage && (
            <form
              onSubmit={handleAssign}
              noValidate
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <h2 className="text-base font-semibold text-slate-900">Assignee</h2>
              {assignError && (
                <Alert>
                  <p>{assignError}</p>
                </Alert>
              )}
              {membersError && (
                <Alert>
                  <p>{membersError}</p>
                </Alert>
              )}
              <div>
                <label htmlFor="task-assignee-update" className="block text-sm font-medium text-slate-700">
                  Assignee
                </label>
                <select
                  id="task-assignee-update"
                  value={assigneeValue}
                  onChange={(event) => setAssigneeValue(event.target.value)}
                  disabled={assigning}
                  className={inputClass}
                >
                  <option value="">Unassigned</option>
                  {assigneeOptions.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.name} ({candidate.email})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={assigning}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {assigning && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {assigning ? 'Saving...' : 'Update assignee'}
              </button>
            </form>
          )}
        </section>
      )}

      <ConfirmDialog
        open={deleteOpen}
        title="Delete task"
        message={`Delete "${task.title}"? This cannot be undone.`}
        confirmLabel="Delete task"
        loading={deleting}
        error={deleteError}
        onConfirm={handleConfirmDelete}
        onCancel={closeDelete}
      />
    </section>
  );
}
