import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Loader2,
  Pencil,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  addProjectMember,
  deleteProject,
  getProject,
  removeProjectMember,
} from '../api/projects.js';
import { listUsers } from '../api/users.js';
import Alert from '../components/Alert.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ProjectStatusBadge from '../components/ProjectStatusBadge.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { canManageProject, formatDate, isUuid } from '../lib/projects.js';

const ROLE_LABELS = {
  ADMIN: 'Admin',
  MANAGER: 'Manager',
  TEAM_MEMBER: 'Team member',
};

const inputClass = (hasError) =>
  `mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:ring-2 disabled:cursor-not-allowed disabled:bg-slate-50 ${
    hasError
      ? 'border-red-400 focus:border-red-500 focus:ring-red-200'
      : 'border-slate-300 focus:border-indigo-500 focus:ring-indigo-200'
  }`;

/** Project details with members, task counts and management actions. */
export default function ProjectDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [project, setProject] = useState(null);
  const [taskCounts, setTaskCounts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState(location.state?.notice ?? '');

  const [users, setUsers] = useState([]);
  const [usersError, setUsersError] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [manualUserId, setManualUserId] = useState('');
  const [memberError, setMemberError] = useState('');
  const [memberFieldError, setMemberFieldError] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  const [removingId, setRemovingId] = useState('');

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');

    getProject(id)
      .then((data) => {
        if (!active) return;
        setProject(data.project);
        setTaskCounts(data.taskCounts ?? null);
      })
      .catch((error) => {
        if (!active) return;
        setProject(null);
        setLoadError(error.message || 'Could not load the project.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  const canManage = canManageProject(user, project);
  const members = project?.members ?? [];
  const isAdmin = user.role === 'ADMIN';

  // Admins can pick a user from the admin user list.
  useEffect(() => {
    if (!canManage || !isAdmin) return undefined;
    let active = true;
    setUsersError('');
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
  }, [canManage, isAdmin]);

  const availableUsers = useMemo(() => {
    const memberIds = new Set(members.map((member) => member.userId));
    return users.filter((candidate) => candidate.isActive && !memberIds.has(candidate.id));
  }, [users, members]);

  const handleAddMember = async (event) => {
    event.preventDefault();
    if (addingMember || !project) return;
    setMemberError('');
    setMemberFieldError('');

    const userId = isAdmin ? selectedUserId : manualUserId.trim();
    if (!userId) {
      setMemberFieldError(isAdmin ? 'Select a user to add' : 'User ID is required');
      return;
    }
    if (!isAdmin && !isUuid(userId)) {
      setMemberFieldError('Enter a valid user ID');
      return;
    }

    setAddingMember(true);
    try {
      const member = await addProjectMember(project.id, userId);
      setProject((current) =>
        current ? { ...current, members: [...(current.members ?? []), member] } : current,
      );
      setSelectedUserId('');
      setManualUserId('');
      setNotice(`${member.user?.name ?? 'The user'} was added to the project.`);
    } catch (error) {
      const field = Array.isArray(error.errors)
        ? error.errors.find((item) => item.path === 'userId')
        : null;
      if (field) {
        setMemberFieldError(field.message);
      } else {
        setMemberError(error.message || 'Could not add the member.');
      }
    } finally {
      setAddingMember(false);
    }
  };

  const handleRemoveMember = async (member) => {
    if (removingId || !project) return;
    setMemberError('');
    setRemovingId(member.userId);
    try {
      await removeProjectMember(project.id, member.userId);
      setProject((current) =>
        current
          ? {
              ...current,
              members: (current.members ?? []).filter((item) => item.userId !== member.userId),
            }
          : current,
      );
      setNotice(`${member.user?.name ?? 'The member'} was removed from the project.`);
    } catch (error) {
      setMemberError(error.message || 'Could not remove the member.');
    } finally {
      setRemovingId('');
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
    if (!project || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await deleteProject(project.id);
      navigate('/projects', {
        replace: true,
        state: { notice: `Project "${project.name}" was deleted.` },
      });
    } catch (error) {
      setDeleteError(error.message || 'Could not delete the project.');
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
        Loading project...
      </div>
    );
  }

  if (loadError || !project) {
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
          <p>{loadError || 'Project not found.'}</p>
        </Alert>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div>
        <Link
          to="/projects"
          className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to projects
        </Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {project.name}
            </h1>
            <ProjectStatusBadge status={project.status} />
          </div>
          {canManage && (
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/projects/${project.id}/edit`}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
                Edit project
              </Link>
              <button
                type="button"
                onClick={openDelete}
                className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-700 transition hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete project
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
        <h2 className="text-base font-semibold text-slate-900">Project details</h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Manager
            </dt>
            <dd className="mt-1 text-sm font-medium text-slate-900">
              {project.manager?.name ?? '—'}
            </dd>
            {project.manager?.email && (
              <dd className="text-xs text-slate-500">{project.manager.email}</dd>
            )}
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Start date
            </dt>
            <dd className="mt-1 text-sm text-slate-900">{formatDate(project.startDate)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              End date
            </dt>
            <dd className="mt-1 text-sm text-slate-900">{formatDate(project.endDate)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Created
            </dt>
            <dd className="mt-1 text-sm text-slate-900">{formatDate(project.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Updated
            </dt>
            <dd className="mt-1 text-sm text-slate-900">{formatDate(project.updatedAt)}</dd>
          </div>
        </dl>
        <div className="mt-5 border-t border-slate-100 pt-4">
          <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Description
          </h3>
          <p className="mt-2 whitespace-pre-line text-sm text-slate-700">
            {project.description || 'No description.'}
          </p>
        </div>
      </section>

      <section
        aria-labelledby="task-summary-heading"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 id="task-summary-heading" className="text-base font-semibold text-slate-900">
            Task summary
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/projects/${project.id}/tasks`}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              View tasks
            </Link>
            {canManage && (
              <Link
                to={`/projects/${project.id}/tasks/new`}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
              >
                New task
              </Link>
            )}
          </div>
        </div>
        {taskCounts && (
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              { label: 'To do', value: taskCounts.TODO ?? 0 },
              { label: 'In progress', value: taskCounts.IN_PROGRESS ?? 0 },
              { label: 'Completed', value: taskCounts.COMPLETED ?? 0 },
              { label: 'Total', value: taskCounts.total ?? 0 },
            ].map((item) => (
              <div key={item.label} className="rounded-lg bg-slate-50 p-3">
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  {item.label}
                </dt>
                <dd className="mt-1 text-xl font-semibold text-slate-900">{item.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section
        aria-labelledby="members-heading"
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <h2 id="members-heading" className="text-base font-semibold text-slate-900">
          Members ({members.length})
        </h2>

        {memberError && (
          <Alert>
            <p>{memberError}</p>
          </Alert>
        )}

        {members.length === 0 ? (
          <p className="text-sm text-slate-600">No members yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {members.map((member) => {
              const memberUser = member.user;
              const isProjectManager = member.userId === project.managerId;
              const memberName = memberUser?.name ?? 'Unknown user';
              return (
                <li
                  key={member.id ?? member.userId}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900">
                      {memberName}
                      {isProjectManager && (
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                          Project manager
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {memberUser?.email}
                      {memberUser ? ' · ' : ''}
                      {ROLE_LABELS[memberUser?.role] ?? memberUser?.role ?? ''}
                      {member.joinedAt ? ` · Joined ${formatDate(member.joinedAt)}` : ''}
                    </p>
                  </div>
                  {canManage && !isProjectManager && (
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(member)}
                      disabled={removingId === member.userId}
                      aria-label={`Remove ${memberName}`}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {removingId === member.userId ? 'Removing...' : 'Remove'}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {canManage && (
          <form
            onSubmit={handleAddMember}
            noValidate
            className="space-y-3 border-t border-slate-100 pt-4"
          >
            <h3 className="text-sm font-semibold text-slate-900">Add a member</h3>

            {isAdmin ? (
              <div>
                <label htmlFor="member-user" className="block text-sm font-medium text-slate-700">
                  User
                </label>
                <select
                  id="member-user"
                  value={selectedUserId}
                  onChange={(event) => setSelectedUserId(event.target.value)}
                  disabled={addingMember}
                  aria-invalid={memberFieldError ? 'true' : undefined}
                  aria-describedby={memberFieldError ? 'member-user-error' : undefined}
                  className={inputClass(Boolean(memberFieldError))}
                >
                  <option value="">Select a user</option>
                  {availableUsers.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.name} ({candidate.email})
                    </option>
                  ))}
                </select>
                {usersError && <p className="mt-1 text-xs text-amber-700">{usersError}</p>}
                {!usersError && availableUsers.length === 0 && (
                  <p className="mt-1 text-xs text-slate-500">
                    All active users are already members.
                  </p>
                )}
                {memberFieldError && (
                  <p id="member-user-error" className="mt-1 text-xs text-red-700">
                    {memberFieldError}
                  </p>
                )}
              </div>
            ) : (
              <div>
                <label
                  htmlFor="member-user-id"
                  className="block text-sm font-medium text-slate-700"
                >
                  User ID
                </label>
                <input
                  id="member-user-id"
                  type="text"
                  value={manualUserId}
                  onChange={(event) => setManualUserId(event.target.value)}
                  disabled={addingMember}
                  placeholder="User UUID"
                  aria-invalid={memberFieldError ? 'true' : undefined}
                  aria-describedby={memberFieldError ? 'member-user-id-error' : undefined}
                  className={inputClass(Boolean(memberFieldError))}
                />
                <p className="mt-1 text-xs text-slate-500">
                  Enter the user ID of the person to add.
                </p>
                {memberFieldError && (
                  <p id="member-user-id-error" className="mt-1 text-xs text-red-700">
                    {memberFieldError}
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={
                addingMember || (isAdmin && (!selectedUserId || availableUsers.length === 0))
              }
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {addingMember ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <UserPlus className="h-4 w-4" aria-hidden="true" />
              )}
              {addingMember ? 'Adding...' : 'Add member'}
            </button>
          </form>
        )}
      </section>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete project"
        message={`Delete "${project.name}"? This cannot be undone.`}
        confirmLabel="Delete project"
        loading={deleting}
        error={deleteError}
        onConfirm={handleConfirmDelete}
        onCancel={closeDelete}
      />
    </section>
  );
}
