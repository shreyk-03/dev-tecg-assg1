import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('./api/auth.js', () => ({
  loginRequest: vi.fn(),
  registerRequest: vi.fn(),
  getCurrentUser: vi.fn(),
}));

vi.mock('./api/projects.js', () => ({
  listProjects: vi.fn(),
  getProject: vi.fn(),
  createProject: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
  listProjectMembers: vi.fn(),
  addProjectMember: vi.fn(),
  removeProjectMember: vi.fn(),
}));

vi.mock('./api/users.js', () => ({
  listUsers: vi.fn(),
}));

vi.mock('./api/tasks.js', () => ({
  listTasks: vi.fn(),
  getTask: vi.fn(),
  createTask: vi.fn(),
  updateTask: vi.fn(),
  updateTaskAssignee: vi.fn(),
  deleteTask: vi.fn(),
}));

import App from './App.jsx';
import { getCurrentUser } from './api/auth.js';
import { getProject, listProjects } from './api/projects.js';
import { listTasks } from './api/tasks.js';
import { AuthProvider } from './context/AuthContext.jsx';
import { ApiError } from './lib/api.js';

const TOKEN_KEY = 'task_team_access_token';
const TIMESTAMP = '2026-12-20T10:00:00.000Z';
const PROJECT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SECOND_PROJECT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TASK_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SECOND_TASK_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const THIRD_TASK_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

const admin = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Admin User',
  email: 'admin@example.com',
  role: 'ADMIN',
  isActive: true,
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
};

const manager = {
  id: '44444444-4444-4444-8444-444444444444',
  name: 'Manager User',
  email: 'manager@example.com',
  role: 'MANAGER',
  isActive: true,
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
};

const member = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Demo Member',
  email: 'member@example.com',
  role: 'TEAM_MEMBER',
  isActive: true,
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
};

function dateOnly(offsetDays) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

function dueDate(offsetDays) {
  return `${dateOnly(offsetDays)}T00:00:00.000Z`;
}

function makeProject(overrides = {}) {
  return {
    id: PROJECT_ID,
    name: 'Apollo Launch',
    description: 'Website relaunch project',
    status: 'ACTIVE',
    startDate: '2026-12-01T00:00:00.000Z',
    endDate: '2027-01-15T00:00:00.000Z',
    managerId: manager.id,
    manager,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    ...overrides,
  };
}

const completedProject = makeProject({
  id: SECOND_PROJECT_ID,
  name: 'Beta Review',
  status: 'COMPLETED',
});

function makeTask(overrides = {}) {
  return {
    id: TASK_ID,
    title: 'Build login page',
    description: 'Create the form and validation',
    status: 'TODO',
    priority: 'HIGH',
    dueDate: dueDate(5),
    projectId: PROJECT_ID,
    assignedToId: member.id,
    createdById: manager.id,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    assignee: member,
    createdBy: manager,
    ...overrides,
  };
}

function mockDashboard({
  projects = [],
  taskCountsByProject = {},
  tasksByProject = {},
  projectTotal = projects.length,
} = {}) {
  listProjects.mockImplementation(async (params = {}) => {
    if (params.status === 'ACTIVE') {
      const count = projects.filter((project) => project.status === 'ACTIVE').length;
      return { projects: [], pagination: { page: 1, limit: 1, total: count, totalPages: count } };
    }
    if (params.status === 'COMPLETED') {
      const count = projects.filter((project) => project.status === 'COMPLETED').length;
      return { projects: [], pagination: { page: 1, limit: 1, total: count, totalPages: count } };
    }
    return {
      projects,
      pagination: {
        page: 1,
        limit: 100,
        total: projectTotal,
        totalPages: projectTotal > 0 ? Math.ceil(projectTotal / 100) : 0,
      },
    };
  });

  getProject.mockImplementation(async (id) => ({
    project: projects.find((project) => project.id === id) ?? makeProject({ id }),
    taskCounts: taskCountsByProject[id] ?? {
      TODO: 0,
      IN_PROGRESS: 0,
      COMPLETED: 0,
      total: 0,
    },
  }));

  listTasks.mockImplementation(async (projectId) => {
    const list = tasksByProject[projectId] ?? [];
    return {
      tasks: list,
      pagination: {
        page: 1,
        limit: 100,
        total: list.length,
        totalPages: list.length > 0 ? 1 : 0,
      },
    };
  });
}

function renderApp(user, initialEntries = ['/dashboard']) {
  window.localStorage.setItem(TOKEN_KEY, 'stored-token');
  getCurrentUser.mockResolvedValue(user);
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

function card(label) {
  return screen.getByRole('article', { name: label });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('dashboard page', () => {
  it('shows loading states while data loads', async () => {
    listProjects.mockReturnValue(new Promise(() => {}));

    renderApp(admin);

    expect(
      await screen.findByRole('heading', { name: 'Welcome, Admin User' }),
    ).toBeInTheDocument();
    expect(within(card('Total accessible projects')).getByText('Loading...')).toBeInTheDocument();
    expect(within(card('Total accessible tasks')).getByText('Loading...')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading your tasks...');
  });

  it('shows project and task summary cards for an admin', async () => {
    mockDashboard({
      projects: [makeProject(), completedProject],
      taskCountsByProject: {
        [PROJECT_ID]: { TODO: 2, IN_PROGRESS: 1, COMPLETED: 3, total: 6 },
        [SECOND_PROJECT_ID]: { TODO: 1, IN_PROGRESS: 0, COMPLETED: 2, total: 3 },
      },
    });

    renderApp(admin);

    await waitFor(() => expect(within(card('Total accessible tasks')).getByText('9')).toBeInTheDocument());
    expect(within(card('Total accessible projects')).getByText('2')).toBeInTheDocument();
    expect(within(card('Active projects')).getByText('1')).toBeInTheDocument();
    expect(within(card('Completed projects')).getByText('1')).toBeInTheDocument();
    expect(within(card('Pending tasks')).getByText('3')).toBeInTheDocument();
    expect(within(card('In progress')).getByText('1')).toBeInTheDocument();
    expect(within(card('Completed tasks')).getByText('5')).toBeInTheDocument();
    expect(within(card('Overdue tasks')).getByText('0')).toBeInTheDocument();

    expect(listProjects).toHaveBeenCalledTimes(1);
    expect(getProject).toHaveBeenCalledWith(PROJECT_ID);
    expect(getProject).toHaveBeenCalledWith(SECOND_PROJECT_ID);
    expect(listTasks).toHaveBeenCalledWith(
      PROJECT_ID,
      expect.objectContaining({ assignedToId: admin.id }),
    );
    expect(listTasks).toHaveBeenCalledWith(
      SECOND_PROJECT_ID,
      expect.objectContaining({ assignedToId: admin.id }),
    );
  });

  it('shows real zero counts and empty states when the user has no projects', async () => {
    mockDashboard({ projects: [] });

    renderApp(member);
    await screen.findByRole('heading', { name: 'Welcome, Demo Member' });

    await waitFor(() =>
      expect(within(card('Total accessible projects')).getByText('0')).toBeInTheDocument(),
    );
    expect(within(card('Active projects')).getByText('0')).toBeInTheDocument();
    expect(within(card('Completed projects')).getByText('0')).toBeInTheDocument();
    expect(within(card('Pending tasks')).getByText('0')).toBeInTheDocument();
    expect(within(card('In progress')).getByText('0')).toBeInTheDocument();
    expect(within(card('Completed tasks')).getByText('0')).toBeInTheDocument();
    expect(within(card('Overdue tasks')).getByText('0')).toBeInTheDocument();
    expect(screen.getAllByText('No tasks assigned to you.').length).toBeGreaterThan(0);
    expect(screen.queryByText('Unavailable')).not.toBeInTheDocument();
    expect(listTasks).not.toHaveBeenCalled();
    expect(getProject).not.toHaveBeenCalled();
  });

  it('shows empty task section messages when projects have no tasks', async () => {
    mockDashboard({ projects: [makeProject()] });

    renderApp(member);

    expect(await screen.findByText('No upcoming tasks with a due date.')).toBeInTheDocument();
    expect(screen.getByText('No overdue tasks.')).toBeInTheDocument();
    expect(screen.getAllByText('No tasks assigned to you.').length).toBeGreaterThan(0);
    expect(within(card('Pending tasks')).getByText('0')).toBeInTheDocument();
  });

  it('shows task summaries with upcoming, overdue and recent sections', async () => {
    const upcoming = makeTask({
      id: TASK_ID,
      title: 'Upcoming task',
      dueDate: dueDate(3),
      status: 'TODO',
      priority: 'HIGH',
    });
    const upcomingOther = makeTask({
      id: SECOND_TASK_ID,
      title: 'Future task',
      projectId: SECOND_PROJECT_ID,
      dueDate: dueDate(7),
      status: 'IN_PROGRESS',
      priority: 'URGENT',
    });
    const overdue = makeTask({
      id: THIRD_TASK_ID,
      title: 'Overdue task',
      dueDate: dueDate(-2),
      status: 'TODO',
      priority: 'MEDIUM',
    });
    const completedPast = makeTask({
      id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
      title: 'Done task',
      dueDate: dueDate(-1),
      status: 'COMPLETED',
    });

    mockDashboard({
      projects: [makeProject(), completedProject],
      taskCountsByProject: {
        [PROJECT_ID]: { TODO: 2, IN_PROGRESS: 0, COMPLETED: 1, total: 3 },
        [SECOND_PROJECT_ID]: { TODO: 0, IN_PROGRESS: 1, COMPLETED: 0, total: 1 },
      },
      tasksByProject: {
        [PROJECT_ID]: [upcoming, overdue, completedPast],
        [SECOND_PROJECT_ID]: [upcomingOther],
      },
    });

    renderApp(admin);

    expect(await screen.findByRole('heading', { name: 'Upcoming tasks' })).toBeInTheDocument();
    const upcomingSection = screen
      .getByRole('heading', { name: 'Upcoming tasks' })
      .closest('section');
    expect(within(upcomingSection).getByRole('link', { name: 'Upcoming task' })).toHaveAttribute(
      'href',
      `/tasks/${TASK_ID}`,
    );
    expect(
      within(upcomingSection).getByRole('link', { name: 'Future task' }),
    ).toBeInTheDocument();
    expect(within(upcomingSection).queryByRole('link', { name: 'Overdue task' })).not.toBeInTheDocument();
    expect(within(upcomingSection).getByRole('link', { name: 'Beta Review' })).toHaveAttribute(
      'href',
      `/projects/${SECOND_PROJECT_ID}`,
    );

    const overdueSection = screen
      .getByRole('heading', { name: 'Overdue tasks' })
      .closest('section');
    expect(within(overdueSection).getByRole('link', { name: 'Overdue task' })).toBeInTheDocument();
    expect(within(overdueSection).queryByRole('link', { name: 'Done task' })).not.toBeInTheDocument();

    expect(
      screen.getByRole('link', { name: 'View all Upcoming tasks' }),
    ).toHaveAttribute('href', '/tasks');
    expect(screen.getByRole('link', { name: 'View all My Tasks' })).toHaveAttribute(
      'href',
      '/tasks',
    );

    expect(within(card('Overdue tasks')).getByText('1')).toBeInTheDocument();
  });

  it('counts only overdue tasks that are not completed', async () => {
    const overdue = makeTask({ title: 'Late report', dueDate: dueDate(-2), status: 'TODO' });
    const completedPast = makeTask({
      id: SECOND_TASK_ID,
      title: 'Old done task',
      dueDate: dueDate(-5),
      status: 'COMPLETED',
    });
    const noDueDate = makeTask({ id: THIRD_TASK_ID, title: 'No due task', dueDate: null });

    mockDashboard({
      projects: [makeProject()],
      tasksByProject: { [PROJECT_ID]: [overdue, completedPast, noDueDate] },
    });

    renderApp(member);

    const overdueSection = (
      await screen.findByRole('heading', { name: 'Overdue tasks' })
    ).closest('section');
    await waitFor(() =>
      expect(within(overdueSection).getByRole('link', { name: 'Late report' })).toBeInTheDocument(),
    );
    expect(
      within(overdueSection).queryByRole('link', { name: 'Old done task' }),
    ).not.toBeInTheDocument();
    expect(within(card('Overdue tasks')).getByText('1')).toBeInTheDocument();
    expect(within(card('Pending tasks')).getByText('2')).toBeInTheDocument();
  });

  it('shows unavailable cards and retries when projects fail to load', async () => {
    const user = userEvent.setup();
    mockDashboard({ projects: [makeProject()] });
    listProjects.mockRejectedValueOnce(
      new ApiError('Cannot reach the server. Make sure the backend is running.', { status: 0 }),
    );

    renderApp(admin);

    const alerts = await screen.findAllByRole('alert');
    expect(alerts[0]).toHaveTextContent(
      'Cannot reach the server. Make sure the backend is running.',
    );
    expect(within(card('Total accessible projects')).getByText('Unavailable')).toBeInTheDocument();
    expect(within(card('Total accessible tasks')).getByText('Unavailable')).toBeInTheDocument();
    expect(within(card('Total accessible projects')).queryByText('0')).not.toBeInTheDocument();
    expect(within(card('Total accessible tasks')).queryByText('0')).not.toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'Retry' })[0]);

    await waitFor(() =>
      expect(within(card('Total accessible projects')).getByText('1')).toBeInTheDocument(),
    );
    expect(within(card('Total accessible tasks')).getByText('0')).toBeInTheDocument();
  });

  it('shows partial task data when one project request fails', async () => {
    const partial = new ApiError('Project not found.', { status: 404 });
    mockDashboard({
      projects: [makeProject(), completedProject],
      taskCountsByProject: {
        [PROJECT_ID]: { TODO: 2, IN_PROGRESS: 0, COMPLETED: 1, total: 3 },
      },
      tasksByProject: { [PROJECT_ID]: [makeTask({ title: 'Visible task' })] },
    });
    getProject.mockImplementation(async (id) => {
      if (id === SECOND_PROJECT_ID) throw partial;
      return {
        project: makeProject(),
        taskCounts: { TODO: 2, IN_PROGRESS: 0, COMPLETED: 1, total: 3 },
      };
    });
    const defaultTasks = listTasks.getMockImplementation();
    listTasks.mockImplementation(async (projectId, params) => {
      if (projectId === SECOND_PROJECT_ID) throw partial;
      return defaultTasks(projectId, params);
    });

    renderApp(admin);

    expect(
      (await screen.findAllByRole('link', { name: 'Visible task' })).length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole('note')).toHaveTextContent(
      'Some projects could not be loaded: 1 of 2. Task sections may be incomplete.',
    );
    expect(within(card('Total accessible tasks')).getByText('3')).toBeInTheDocument();
    expect(within(card('Total accessible tasks')).getByText(
      'Partial: 1 of 2 projects loaded.',
    )).toBeInTheDocument();
    expect(within(card('Pending tasks')).getByText('2')).toBeInTheDocument();
  });

  it('shows unavailable task counts when every project count request fails', async () => {
    mockDashboard({
      projects: [makeProject()],
      tasksByProject: { [PROJECT_ID]: [makeTask({ title: 'Visible task' })] },
    });
    getProject.mockRejectedValue(new ApiError('Project not found.', { status: 404 }));

    renderApp(manager);

    expect(
      (await screen.findAllByRole('link', { name: 'Visible task' })).length,
    ).toBeGreaterThan(0);
    expect(within(card('Total accessible tasks')).getByText('Unavailable')).toBeInTheDocument();
    expect(within(card('Pending tasks')).getByText('Unavailable')).toBeInTheDocument();
    expect(within(card('Total accessible projects')).getByText('1')).toBeInTheDocument();
    expect(within(card('Total accessible tasks')).queryByText('0')).not.toBeInTheDocument();
  });

  it('shows only personal task summaries to a team member', async () => {
    mockDashboard({
      projects: [makeProject(), completedProject],
      tasksByProject: {
        [PROJECT_ID]: [
          makeTask({ title: 'Todo task', status: 'TODO' }),
          makeTask({ id: SECOND_TASK_ID, title: 'Progress task', status: 'IN_PROGRESS' }),
          makeTask({ id: THIRD_TASK_ID, title: 'Done task', status: 'COMPLETED' }),
          makeTask({
            id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
            title: 'Late task',
            status: 'TODO',
            dueDate: dueDate(-2),
          }),
        ],
      },
    });

    renderApp(member);

    await waitFor(() =>
      expect(within(card('Pending tasks')).getByText('2')).toBeInTheDocument(),
    );
    expect(within(card('In progress')).getByText('1')).toBeInTheDocument();
    expect(within(card('Completed tasks')).getByText('1')).toBeInTheDocument();
    expect(within(card('Overdue tasks')).getByText('1')).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Total accessible tasks' })).not.toBeInTheDocument();
    expect(getProject).not.toHaveBeenCalled();
    expect(listTasks).toHaveBeenCalledWith(
      PROJECT_ID,
      expect.objectContaining({ assignedToId: member.id }),
    );
    expect(screen.getByRole('link', { name: 'Open projects' })).toHaveAttribute('href', '/projects');
    expect(screen.getByRole('link', { name: 'Open my tasks' })).toHaveAttribute('href', '/tasks');
    expect(screen.queryByRole('link', { name: 'Manage users' })).not.toBeInTheDocument();
  });

  it('shows admin quick links including users', async () => {
    mockDashboard({ projects: [makeProject()] });

    renderApp(admin);

    await waitFor(() =>
      expect(within(card('Total accessible projects')).getByText('1')).toBeInTheDocument(),
    );
    expect(screen.getByRole('link', { name: 'Manage users' })).toHaveAttribute('href', '/users');
    expect(screen.getByRole('link', { name: 'Open projects' })).toHaveAttribute('href', '/projects');
    expect(screen.getByRole('link', { name: 'Open my tasks' })).toHaveAttribute('href', '/tasks');
  });

  it('shows manager quick links without user management', async () => {
    mockDashboard({ projects: [makeProject()] });

    renderApp(manager);

    await waitFor(() =>
      expect(within(card('Total accessible projects')).getByText('1')).toBeInTheDocument(),
    );
    expect(screen.getByRole('link', { name: 'Open my tasks' })).toHaveAttribute('href', '/tasks');
    expect(screen.queryByRole('link', { name: 'Manage users' })).not.toBeInTheDocument();
  });

  it('does not duplicate requests in StrictMode', async () => {
    window.localStorage.setItem(TOKEN_KEY, 'stored-token');
    getCurrentUser.mockResolvedValue(admin);
    mockDashboard({
      projects: [makeProject()],
      taskCountsByProject: {
        [PROJECT_ID]: { TODO: 1, IN_PROGRESS: 0, COMPLETED: 0, total: 1 },
      },
      tasksByProject: { [PROJECT_ID]: [makeTask()] },
    });

    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/dashboard']}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>
      </StrictMode>,
    );

    await waitFor(() =>
      expect(within(card('Total accessible tasks')).getByText('1')).toBeInTheDocument(),
    );
    expect(listProjects).toHaveBeenCalledTimes(1);
    expect(getProject).toHaveBeenCalledTimes(1);
    expect(listTasks).toHaveBeenCalledTimes(1);
  });
});
