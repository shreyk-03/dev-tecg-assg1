import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, RefreshCw } from 'lucide-react';
import Alert from '../components/Alert.jsx';
import DashboardCard from '../components/DashboardCard.jsx';
import TaskSection from '../components/TaskSection.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import {
  isTaskOverdue,
  isTaskUpcoming,
  sortTasks,
  summarizeMyTasks,
  todayUtcDate,
} from '../lib/tasks.js';
import {
  loadMyTasksAcrossProjects,
  loadProjectSummary,
  loadProjectTaskCounts,
} from '../lib/taskData.js';

const ROLE_LABELS = {
  ADMIN: 'Admin',
  MANAGER: 'Manager',
  TEAM_MEMBER: 'Team member',
};

const ROLE_SUMMARIES = {
  ADMIN: 'You can manage all projects, tasks and users.',
  MANAGER: 'You can manage projects you own and the tasks inside them.',
  TEAM_MEMBER: 'You can view your projects and update the status of tasks assigned to you.',
};

const SECTION_LIMIT = 5;

const secondaryButtonClass =
  'inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-60';

const quickLinkClass =
  'inline-flex items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';

/**
 * Basic dashboard with project and task summary cards and task sections.
 * Each data source has its own loading and error state. A failed request is
 * shown as unavailable, never as zero.
 */
export default function DashboardPage() {
  const { user } = useAuth();
  const roleLabel = ROLE_LABELS[user.role] ?? user.role;
  const canViewAllTaskCounts = user.role === 'ADMIN' || user.role === 'MANAGER';

  const [refreshKey, setRefreshKey] = useState(0);

  const [projectsState, setProjectsState] = useState({
    status: 'loading',
    projects: [],
    total: 0,
    activeCount: null,
    completedCount: null,
    countsError: '',
    error: '',
  });
  const [taskCountsState, setTaskCountsState] = useState({
    status: 'loading',
    counts: null,
    failedProjects: [],
    totalProjects: 0,
    error: '',
  });
  const [myTasksState, setMyTasksState] = useState({
    status: 'loading',
    tasks: [],
    failedProjects: [],
    truncated: false,
    totalProjects: 0,
    error: '',
  });

  const lastKeyRef = useRef('');
  const requestRef = useRef(0);

  useEffect(() => {
    const key = `${user.id}:${refreshKey}`;
    // Skips a duplicate load from a React StrictMode effect replay.
    if (lastKeyRef.current === key) return;
    lastKeyRef.current = key;
    const requestId = ++requestRef.current;
    const isCurrent = () => requestRef.current === requestId;

    setProjectsState((current) => ({
      ...current,
      status: 'loading',
      error: '',
      countsError: '',
    }));
    setTaskCountsState((current) => ({
      ...current,
      status: 'loading',
      error: '',
    }));
    setMyTasksState((current) => ({
      ...current,
      status: 'loading',
      error: '',
    }));

    (async () => {
      let summary;
      try {
        summary = await loadProjectSummary();
      } catch (error) {
        if (!isCurrent()) return;
        const message = error.message || 'Could not load the dashboard data.';
        setProjectsState({
          status: 'error',
          projects: [],
          total: 0,
          activeCount: null,
          completedCount: null,
          countsError: '',
          error: message,
        });
        setTaskCountsState({
          status: 'error',
          counts: null,
          failedProjects: [],
          totalProjects: 0,
          error: 'Task counts could not be loaded because projects could not be loaded.',
        });
        setMyTasksState({
          status: 'error',
          tasks: [],
          failedProjects: [],
          truncated: false,
          totalProjects: 0,
          error: 'Your tasks could not be loaded because projects could not be loaded.',
        });
        return;
      }

      if (!isCurrent()) return;
      setProjectsState({
        status: 'ready',
        projects: summary.projects,
        total: summary.total,
        activeCount: summary.activeCount,
        completedCount: summary.completedCount,
        countsError: summary.countsError,
        error: '',
      });

      const projectCount = summary.projects.length;

      const tasksLoad = loadMyTasksAcrossProjects(summary.projects, user.id)
        .then((result) => {
          if (!isCurrent()) return;
          if (projectCount > 0 && result.failedProjects.length === projectCount) {
            setMyTasksState({
              status: 'error',
              tasks: [],
              failedProjects: result.failedProjects,
              truncated: result.truncated,
              totalProjects: projectCount,
              error: result.failedProjects[0]?.error?.message || 'Could not load your tasks.',
            });
            return;
          }
          setMyTasksState({
            status: 'ready',
            tasks: result.tasks,
            failedProjects: result.failedProjects,
            truncated: result.truncated,
            totalProjects: projectCount,
            error: '',
          });
        })
        .catch((error) => {
          if (!isCurrent()) return;
          setMyTasksState({
            status: 'error',
            tasks: [],
            failedProjects: [],
            truncated: false,
            totalProjects: projectCount,
            error: error.message || 'Could not load your tasks.',
          });
        });

      const countsLoad = !canViewAllTaskCounts
        ? Promise.resolve()
        : loadProjectTaskCounts(summary.projects)
            .then((result) => {
              if (!isCurrent()) return;
              if (
                result.totalProjects > 0 &&
                result.failedProjects.length === result.totalProjects
              ) {
                setTaskCountsState({
                  status: 'error',
                  counts: null,
                  failedProjects: result.failedProjects,
                  totalProjects: result.totalProjects,
                  error: 'Task counts could not be loaded for any project.',
                });
                return;
              }
              setTaskCountsState({
                status: 'ready',
                counts: result.counts,
                failedProjects: result.failedProjects,
                totalProjects: result.totalProjects,
                error: '',
              });
            })
            .catch((error) => {
              if (!isCurrent()) return;
              setTaskCountsState({
                status: 'error',
                counts: null,
                failedProjects: [],
                totalProjects: projectCount,
                error: error.message || 'Could not load project task counts.',
              });
            });

      await Promise.allSettled([tasksLoad, countsLoad]);
    })();
  }, [user.id, refreshKey, canViewAllTaskCounts]);

  const projectCards = useMemo(() => {
    const loading = projectsState.status === 'loading';
    const failed = projectsState.status === 'error';

    const projectStatusCard = (label, value, note, errorNote) => {
      if (loading) return { label, status: 'loading', note: '' };
      if (failed) return { label, status: 'unavailable', note: projectsState.error };
      if (value === null) return { label, status: 'unavailable', note: errorNote };
      return { label, status: 'ready', value, note };
    };

    const cards = [
      projectStatusCard(
        'Total accessible projects',
        projectsState.total,
        'Projects you can access.',
        '',
      ),
      projectStatusCard(
        'Active projects',
        projectsState.activeCount,
        'Projects with status Active.',
        projectsState.countsError || 'Active project count could not be loaded.',
      ),
      projectStatusCard(
        'Completed projects',
        projectsState.completedCount,
        'Projects with status Completed.',
        projectsState.countsError || 'Completed project count could not be loaded.',
      ),
    ];

    return cards.map((card) =>
      card.status === 'loading' || card.status === 'unavailable'
        ? card
        : { ...card, value: card.value ?? 0 },
    );
  }, [projectsState]);

  const projectCountsNote = useMemo(() => {
    if (taskCountsState.status !== 'ready') return '';
    if (taskCountsState.failedProjects.length > 0) {
      const loaded = taskCountsState.totalProjects - taskCountsState.failedProjects.length;
      return `Partial: ${loaded} of ${taskCountsState.totalProjects} projects loaded.`;
    }
    return 'Across accessible projects.';
  }, [taskCountsState]);

  const taskCountCards = useMemo(() => {
    const card = (label, key) => {
      if (taskCountsState.status === 'loading') return { label, status: 'loading', note: '' };
      if (taskCountsState.status === 'error') {
        return { label, status: 'unavailable', note: taskCountsState.error };
      }
      return {
        label,
        status: 'ready',
        value: taskCountsState.counts?.[key] ?? 0,
        note: projectCountsNote,
      };
    };
    return [
      card('Total accessible tasks', 'total'),
      card('Pending tasks', 'TODO'),
      card('In progress', 'IN_PROGRESS'),
      card('Completed tasks', 'COMPLETED'),
    ];
  }, [taskCountsState, projectCountsNote]);

  const myTaskSummary = useMemo(
    () => summarizeMyTasks(myTasksState.tasks),
    [myTasksState.tasks],
  );

  const myTasksNote = useMemo(() => {
    if (myTasksState.status !== 'ready') return '';
    if (myTasksState.failedProjects.length > 0) {
      const loaded = myTasksState.totalProjects - myTasksState.failedProjects.length;
      return `Partial: ${loaded} of ${myTasksState.totalProjects} projects loaded.`;
    }
    if (myTasksState.truncated) {
      return 'Partial: some projects have more than 100 assigned tasks.';
    }
    return 'Assigned to you.';
  }, [myTasksState]);

  const personalCards = useMemo(() => {
    const card = (label, value, note) => {
      if (myTasksState.status === 'loading') return { label, status: 'loading', note: '' };
      if (myTasksState.status === 'error') {
        return { label, status: 'unavailable', note: myTasksState.error };
      }
      return { label, status: 'ready', value, note };
    };
    return [
      card('Pending tasks', myTaskSummary.TODO, myTasksNote),
      card('In progress', myTaskSummary.IN_PROGRESS, myTasksNote),
      card('Completed tasks', myTaskSummary.COMPLETED, myTasksNote),
      card('Overdue tasks', myTaskSummary.overdue, myTasksNote),
    ];
  }, [myTasksState, myTaskSummary, myTasksNote]);

  const overdueTasks = useMemo(() => {
    const today = todayUtcDate();
    return sortTasks(
      myTasksState.tasks.filter((task) => isTaskOverdue(task, today)),
      'dueDate',
      'asc',
    ).slice(0, SECTION_LIMIT);
  }, [myTasksState.tasks]);

  const upcomingTasks = useMemo(() => {
    const today = todayUtcDate();
    return sortTasks(
      myTasksState.tasks.filter((task) => isTaskUpcoming(task, today)),
      'dueDate',
      'asc',
    ).slice(0, SECTION_LIMIT);
  }, [myTasksState.tasks]);

  const recentTasks = useMemo(
    () => sortTasks(myTasksState.tasks, 'createdAt', 'desc').slice(0, SECTION_LIMIT),
    [myTasksState.tasks],
  );

  const myTaskRows = useMemo(() => {
    const today = todayUtcDate();
    const overdue = sortTasks(
      myTasksState.tasks.filter((task) => isTaskOverdue(task, today)),
      'dueDate',
      'asc',
    );
    const rest = sortTasks(
      myTasksState.tasks.filter((task) => !isTaskOverdue(task, today)),
      'dueDate',
      'asc',
    );
    return [...overdue, ...rest].slice(0, SECTION_LIMIT);
  }, [myTasksState.tasks]);

  const failedTaskProjects = myTasksState.failedProjects.length;

  return (
    <div className="space-y-8">
      <section>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-indigo-600">
              Dashboard
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Welcome, {user.name}
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Signed in as {user.email} · {roleLabel}
            </p>
            <p className="mt-1 text-sm text-slate-600">{ROLE_SUMMARIES[user.role]}</p>
          </div>
          <button
            type="button"
            onClick={() => setRefreshKey((key) => key + 1)}
            className={secondaryButtonClass}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Link to="/projects" className={quickLinkClass}>
            Open projects
          </Link>
          <Link to="/tasks" className={quickLinkClass}>
            Open my tasks
          </Link>
          {user.role === 'ADMIN' && (
            <Link to="/users" className={quickLinkClass}>
              Manage users
            </Link>
          )}
        </div>

        {projectsState.status === 'error' && (
          <div className="mt-4 space-y-3">
            <Alert>
              <p>{projectsState.error}</p>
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
      </section>

      <section aria-labelledby="summary-heading" className="space-y-4">
        <h2 id="summary-heading" className="text-base font-semibold text-slate-900">
          Summary
        </h2>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {projectCards.map((card) => (
            <DashboardCard key={card.label} {...card} />
          ))}
          {canViewAllTaskCounts &&
            taskCountCards.map((card) => <DashboardCard key={card.label} {...card} />)}
          {!canViewAllTaskCounts &&
            personalCards.map((card) => <DashboardCard key={card.label} {...card} />)}
        </div>

        {canViewAllTaskCounts && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <DashboardCard label="Overdue tasks" {...personalCards[3]} />
          </div>
        )}
      </section>

      <section aria-labelledby="your-tasks-heading" className="space-y-4">
        <h2 id="your-tasks-heading" className="text-base font-semibold text-slate-900">
          Your tasks
        </h2>

        {myTasksState.status === 'loading' && (
          <div
            role="status"
            className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600"
          >
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            Loading your tasks...
          </div>
        )}

        {myTasksState.status === 'error' && (
          <div className="space-y-3">
            <Alert>
              <p>{myTasksState.error}</p>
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

        {myTasksState.status === 'ready' && (
          <>
            {failedTaskProjects > 0 && (
              <p role="note" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                Some projects could not be loaded: {failedTaskProjects} of{' '}
                {myTasksState.totalProjects}. Task sections may be incomplete.
              </p>
            )}
            {myTasksState.truncated && (
              <p role="note" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                Some projects have more than 100 assigned tasks. Task sections only use the first
                100 tasks from each project.
              </p>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
              <TaskSection
                title="My Tasks"
                tasks={myTaskRows}
                emptyText="No tasks assigned to you."
              />
              <TaskSection
                title="Upcoming tasks"
                tasks={upcomingTasks}
                emptyText="No upcoming tasks with a due date."
              />
              <TaskSection
                title="Overdue tasks"
                tasks={overdueTasks}
                emptyText="No overdue tasks."
              />
              <TaskSection
                title="Recently created tasks"
                tasks={recentTasks}
                emptyText="No tasks assigned to you."
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
