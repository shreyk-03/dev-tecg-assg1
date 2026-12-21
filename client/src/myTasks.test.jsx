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
import { listTasks, updateTask } from './api/tasks.js';
import { AuthProvider } from './context/AuthContext.jsx';
import { ApiError } from './lib/api.js';

const TOKEN_KEY = 'task_team_access_token';
const TIMESTAMP = '2026-12-20T10:00:00.000Z';
const PROJECT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SECOND_PROJECT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TASK_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SECOND_TASK_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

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

const otherManager = {
  ...manager,
  id: '55555555-5555-4555-8555-555555555555',
  name: 'Other Manager',
  email: 'other@example.com',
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

const secondProject = makeProject({
  id: SECOND_PROJECT_ID,
  name: 'Beta Review',
  managerId: otherManager.id,
  manager: otherManager,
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

function mockProjects(projects, total = projects.length) {
  listProjects.mockResolvedValue({
    projects,
    pagination: {
      page: 1,
      limit: 100,
      total,
      totalPages: total > 0 ? Math.ceil(total / 100) : 0,
    },
  });
}

function mockTasks(tasksByProject) {
  listTasks.mockImplementation(async (projectId, params = {}) => {
    let list = tasksByProject[projectId] ?? [];
    if (params.search) {
      const needle = params.search.toLowerCase();
      list = list.filter((task) => task.title.toLowerCase().includes(needle));
    }
    if (params.status) list = list.filter((task) => task.status === params.status);
    if (params.priority) list = list.filter((task) => task.priority === params.priority);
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

function renderApp(user, initialEntries = ['/tasks']) {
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

beforeEach(() => {
  vi.clearAllMocks();
});

describe('my tasks page', () => {
  it('shows a loading state while projects load', async () => {
    listProjects.mockReturnValue(new Promise(() => {}));

    renderApp(member);

    expect(await screen.findByRole('heading', { name: 'My Tasks' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading your tasks...');
  });

  it('shows an empty state when the user has no projects', async () => {
    mockProjects([]);

    renderApp(member);

    expect(await screen.findByRole('heading', { name: 'My Tasks' })).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'No tasks assigned to you' }),
    ).toBeInTheDocument();
    expect(listTasks).not.toHaveBeenCalled();
  });

  it('shows an empty state when projects have no assigned tasks', async () => {
    mockProjects([makeProject()]);
    mockTasks({});

    renderApp(member);

    expect(
      await screen.findByRole('heading', { name: 'No tasks assigned to you' }),
    ).toBeInTheDocument();
    expect(listTasks).toHaveBeenCalledWith(PROJECT_ID, {
      page: 1,
      limit: 100,
      assignedToId: member.id,
      sortBy: 'dueDate',
      sortOrder: 'asc',
    });
    expect(getProject).not.toHaveBeenCalled();
  });

  it('shows an API error and retries the project load', async () => {
    const user = userEvent.setup();
    mockProjects([makeProject()]);
    mockTasks({ [PROJECT_ID]: [makeTask()] });
    listProjects.mockRejectedValueOnce(
      new ApiError('Cannot reach the server. Make sure the backend is running.', { status: 0 }),
    );

    renderApp(member);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cannot reach the server. Make sure the backend is running.',
    );
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('link', { name: 'Build login page' })).toBeInTheDocument();
    expect(listProjects).toHaveBeenCalledTimes(2);
  });

  it('loads tasks across projects with the current user assignment filter', async () => {
    mockProjects([makeProject(), secondProject]);
    mockTasks({
      [PROJECT_ID]: [makeTask()],
      [SECOND_PROJECT_ID]: [
        makeTask({
          id: SECOND_TASK_ID,
          title: 'Review API docs',
          description: 'Check every endpoint',
          projectId: SECOND_PROJECT_ID,
          status: 'IN_PROGRESS',
          priority: 'LOW',
          dueDate: dueDate(3),
        }),
      ],
    });

    renderApp(member);

    expect(await screen.findByRole('link', { name: 'Build login page' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review API docs' })).toBeInTheDocument();
    expect(listTasks).toHaveBeenCalledTimes(2);
    expect(listTasks).toHaveBeenCalledWith(
      PROJECT_ID,
      expect.objectContaining({ assignedToId: member.id }),
    );
    expect(listTasks).toHaveBeenCalledWith(
      SECOND_PROJECT_ID,
      expect.objectContaining({ assignedToId: member.id }),
    );

    const table = screen.getByRole('table');
    expect(within(table).getByRole('link', { name: 'Apollo Launch' })).toHaveAttribute(
      'href',
      `/projects/${PROJECT_ID}`,
    );
    expect(within(table).getByRole('link', { name: 'Beta Review' })).toHaveAttribute(
      'href',
      `/projects/${SECOND_PROJECT_ID}`,
    );
    expect(within(table).getByText('Create the form and validation')).toBeInTheDocument();
    expect(within(table).getAllByText('In progress').length).toBeGreaterThan(0);
    expect(within(table).getByText('High')).toBeInTheDocument();
    expect(getProject).not.toHaveBeenCalled();
  });

  it('sends the title search to the task API', async () => {
    const user = userEvent.setup();
    mockProjects([makeProject()]);
    mockTasks({
      [PROJECT_ID]: [
        makeTask(),
        makeTask({ id: SECOND_TASK_ID, title: 'Fix header spacing', status: 'COMPLETED' }),
      ],
    });

    renderApp(member);
    await screen.findByRole('link', { name: 'Build login page' });

    await user.type(screen.getByLabelText('Search tasks'), 'login');
    await user.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(listTasks).toHaveBeenLastCalledWith(
        PROJECT_ID,
        expect.objectContaining({ search: 'login', assignedToId: member.id }),
      ),
    );
    expect(await screen.findByRole('link', { name: 'Build login page' })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Fix header spacing' })).not.toBeInTheDocument(),
    );
  });

  it('sends status and priority filters and clears them', async () => {
    const user = userEvent.setup();
    mockProjects([makeProject()]);
    mockTasks({
      [PROJECT_ID]: [
        makeTask(),
        makeTask({
          id: SECOND_TASK_ID,
          title: 'Urgent task',
          status: 'IN_PROGRESS',
          priority: 'URGENT',
        }),
      ],
    });

    renderApp(member);
    await screen.findByRole('link', { name: 'Build login page' });

    await user.selectOptions(screen.getByLabelText('Status'), 'IN_PROGRESS');
    await waitFor(() =>
      expect(listTasks).toHaveBeenLastCalledWith(
        PROJECT_ID,
        expect.objectContaining({ status: 'IN_PROGRESS', assignedToId: member.id }),
      ),
    );

    await user.selectOptions(screen.getByLabelText('Priority'), 'URGENT');
    await waitFor(() =>
      expect(listTasks).toHaveBeenLastCalledWith(
        PROJECT_ID,
        expect.objectContaining({
          status: 'IN_PROGRESS',
          priority: 'URGENT',
          assignedToId: member.id,
        }),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Clear task filters' }));
    await waitFor(() => {
      const params = listTasks.mock.calls.at(-1)[1];
      expect(params).not.toHaveProperty('status');
      expect(params).not.toHaveProperty('priority');
      expect(params.assignedToId).toBe(member.id);
    });
  });

  it('sends sorting values and orders merged tasks across projects', async () => {
    const user = userEvent.setup();
    mockProjects([makeProject(), secondProject]);
    mockTasks({
      [PROJECT_ID]: [makeTask({ title: 'Late task', dueDate: dueDate(10) })],
      [SECOND_PROJECT_ID]: [
        makeTask({
          id: SECOND_TASK_ID,
          title: 'Soon task',
          projectId: SECOND_PROJECT_ID,
          dueDate: dueDate(2),
        }),
      ],
    });

    renderApp(member);
    await screen.findByRole('link', { name: 'Late task' });

    const rows = screen.getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Soon task');
    expect(rows[2]).toHaveTextContent('Late task');

    expect(listTasks.mock.calls[0][1]).toEqual({
      page: 1,
      limit: 100,
      assignedToId: member.id,
      sortBy: 'dueDate',
      sortOrder: 'asc',
    });

    const lastParams = () => listTasks.mock.calls.at(-1)[1];

    await user.selectOptions(screen.getByLabelText('Sort by'), 'title');
    await waitFor(() =>
      expect(lastParams()).toEqual(expect.objectContaining({ sortBy: 'title', sortOrder: 'asc' })),
    );

    await user.selectOptions(screen.getByLabelText('Sort order'), 'desc');
    await waitFor(() =>
      expect(lastParams()).toEqual(
        expect.objectContaining({ sortBy: 'title', sortOrder: 'desc' }),
      ),
    );
  });

  it('paginates merged tasks without extra API calls', async () => {
    const user = userEvent.setup();
    const tasks = Array.from({ length: 12 }, (_, index) => {
      const number = String(index + 1).padStart(2, '0');
      return makeTask({
        id: `task-${number}`,
        title: `Task ${number}`,
        dueDate: '2027-01-10T00:00:00.000Z',
      });
    });
    mockProjects([makeProject()]);
    mockTasks({ [PROJECT_ID]: tasks });

    renderApp(member);
    await screen.findByRole('link', { name: 'Task 01' });

    expect(screen.getByText('Showing 10 of 12 tasks')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Task 11' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Page 2 of 2')).toBeInTheDocument();
    expect(screen.getByText('Showing 2 of 12 tasks')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Task 11' })).toBeInTheDocument();
    expect(listTasks).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('Page 1 of 2')).toBeInTheDocument();
    expect(listTasks).toHaveBeenCalledTimes(1);
  });

  it('links each task to its details and project', async () => {
    mockProjects([makeProject()]);
    mockTasks({ [PROJECT_ID]: [makeTask()] });

    renderApp(member);
    const titleLink = await screen.findByRole('link', { name: 'Build login page' });

    expect(titleLink).toHaveAttribute('href', `/tasks/${TASK_ID}`);
    const table = screen.getByRole('table');
    expect(within(table).getByRole('link', { name: 'View' })).toHaveAttribute(
      'href',
      `/tasks/${TASK_ID}`,
    );
    expect(within(table).getByRole('link', { name: 'Apollo Launch' })).toHaveAttribute(
      'href',
      `/projects/${PROJECT_ID}`,
    );
  });

  it('updates the status as a team member with a status-only payload', async () => {
    const user = userEvent.setup();
    const task = makeTask({ assignedToId: member.id });
    mockProjects([makeProject()]);
    mockTasks({ [PROJECT_ID]: [task] });
    updateTask.mockResolvedValue({ ...task, status: 'COMPLETED' });

    renderApp(member);
    await screen.findByRole('link', { name: 'Build login page' });

    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New task' })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Status for Build login page'), 'COMPLETED');
    await user.click(screen.getByRole('button', { name: 'Save status for Build login page' }));

    await waitFor(() => expect(updateTask).toHaveBeenCalledWith(TASK_ID, { status: 'COMPLETED' }));
    expect(Object.keys(updateTask.mock.calls[0][1])).toEqual(['status']);
    expect(
      await screen.findByText('Status for "Build login page" was updated.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Status for Build login page')).toHaveValue('COMPLETED');
  });

  it('shows a permission error when the status update fails', async () => {
    const user = userEvent.setup();
    const task = makeTask({ assignedToId: member.id });
    mockProjects([makeProject()]);
    mockTasks({ [PROJECT_ID]: [task] });
    updateTask.mockRejectedValue(
      new ApiError('Team members can only update the status of a task assigned to them.', {
        status: 403,
      }),
    );

    renderApp(member);
    await screen.findByRole('link', { name: 'Build login page' });

    await user.selectOptions(screen.getByLabelText('Status for Build login page'), 'IN_PROGRESS');
    await user.click(screen.getByRole('button', { name: 'Save status for Build login page' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Team members can only update the status of a task assigned to them.',
    );
    expect(screen.getByRole('link', { name: 'Build login page' })).toBeInTheDocument();
  });

  it('shows a field validation error for the status update', async () => {
    const user = userEvent.setup();
    const task = makeTask({ assignedToId: member.id });
    mockProjects([makeProject()]);
    mockTasks({ [PROJECT_ID]: [task] });
    updateTask.mockRejectedValue(
      new ApiError('Validation failed', {
        status: 400,
        errors: [{ path: 'status', message: 'Status must be one of: TODO, IN_PROGRESS, COMPLETED' }],
      }),
    );

    renderApp(member);
    await screen.findByRole('link', { name: 'Build login page' });

    await user.selectOptions(screen.getByLabelText('Status for Build login page'), 'COMPLETED');
    await user.click(screen.getByRole('button', { name: 'Save status for Build login page' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Status must be one of: TODO, IN_PROGRESS, COMPLETED',
    );
  });

  it('prevents duplicate status submissions while saving', async () => {
    const user = userEvent.setup();
    const task = makeTask({ assignedToId: member.id });
    mockProjects([makeProject()]);
    mockTasks({ [PROJECT_ID]: [task] });
    updateTask.mockReturnValue(new Promise(() => {}));

    renderApp(member);
    await screen.findByRole('link', { name: 'Build login page' });

    await user.selectOptions(screen.getByLabelText('Status for Build login page'), 'IN_PROGRESS');
    const saveButton = screen.getByRole('button', { name: 'Save status for Build login page' });
    await user.click(saveButton);
    expect(saveButton).toBeDisabled();
    await user.click(saveButton);
    expect(updateTask).toHaveBeenCalledTimes(1);
  });

  it('lets a manager edit only tasks in managed projects', async () => {
    const managedTask = makeTask({
      id: TASK_ID,
      title: 'Managed task',
      assignedToId: manager.id,
      assignee: manager,
    });
    const memberTask = makeTask({
      id: SECOND_TASK_ID,
      title: 'Member-managed task',
      projectId: SECOND_PROJECT_ID,
      assignedToId: manager.id,
      assignee: manager,
    });
    mockProjects([makeProject(), secondProject]);
    mockTasks({
      [PROJECT_ID]: [managedTask],
      [SECOND_PROJECT_ID]: [memberTask],
    });

    renderApp(manager);
    await screen.findByRole('link', { name: 'Managed task' });

    const managedRow = screen.getByRole('link', { name: 'Managed task' }).closest('tr');
    const otherRow = screen.getByRole('link', { name: 'Member-managed task' }).closest('tr');

    expect(within(managedRow).getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      `/tasks/${TASK_ID}/edit`,
    );
    expect(within(otherRow).queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument();
    expect(within(managedRow).getByLabelText('Status for Managed task')).toBeInTheDocument();
    expect(
      within(otherRow).queryByLabelText('Status for Member-managed task'),
    ).not.toBeInTheDocument();
    expect(listTasks).toHaveBeenCalledWith(
      PROJECT_ID,
      expect.objectContaining({ assignedToId: manager.id }),
    );
    expect(screen.queryByRole('link', { name: 'New task' })).not.toBeInTheDocument();
  });

  it('shows an admin edit link for tasks and no delete or assign controls', async () => {
    const task = makeTask({ assignedToId: admin.id, assignee: admin });
    mockProjects([makeProject()]);
    mockTasks({ [PROJECT_ID]: [task] });

    renderApp(admin);
    await screen.findByRole('link', { name: 'Build login page' });

    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      `/tasks/${TASK_ID}/edit`,
    );
    expect(screen.getByLabelText('Status for Build login page')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /assign/i })).not.toBeInTheDocument();
  });

  it('handles a project task failure without hiding other project tasks', async () => {
    mockProjects([makeProject(), secondProject]);
    const forbidden = new ApiError('Project not found.', { status: 404 });
    listTasks.mockImplementation(async (projectId) => {
      if (projectId === SECOND_PROJECT_ID) throw forbidden;
      return {
        tasks: [makeTask()],
        pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
      };
    });

    renderApp(member);

    expect(await screen.findByRole('link', { name: 'Build login page' })).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(
      'Some projects could not be loaded: 1 of 2. The task list may be incomplete.',
    );
  });

  it('shows an error with retry when every project task request fails', async () => {
    const user = userEvent.setup();
    mockProjects([makeProject()]);
    listTasks.mockRejectedValueOnce(new ApiError('Project not found.', { status: 404 }));
    listTasks.mockResolvedValueOnce({
      tasks: [makeTask()],
      pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
    });

    renderApp(member);

    expect(await screen.findByRole('alert')).toHaveTextContent('Project not found.');
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('link', { name: 'Build login page' })).toBeInTheDocument();
    expect(listProjects).toHaveBeenCalledTimes(1);
  });

  it('shows a partial-data notice when one project has more than 100 assigned tasks', async () => {
    mockProjects([makeProject()]);
    listTasks.mockResolvedValue({
      tasks: [makeTask()],
      pagination: { page: 1, limit: 100, total: 140, totalPages: 2 },
    });

    renderApp(member);
    await screen.findByRole('link', { name: 'Build login page' });

    expect(screen.getByRole('note')).toHaveTextContent(
      'Some projects have more than 100 matching tasks.',
    );
  });

  it('shows a notice when the user has more than 100 accessible projects', async () => {
    mockProjects([makeProject()], 150);
    mockTasks({ [PROJECT_ID]: [makeTask()] });

    renderApp(member);
    await screen.findByRole('link', { name: 'Build login page' });

    expect(screen.getByRole('note')).toHaveTextContent(
      'Only the first 100 projects are loaded. Your task list may be incomplete.',
    );
    expect(listTasks).toHaveBeenCalledTimes(1);
  });

  it('opens the same page at /my-tasks', async () => {
    mockProjects([makeProject()]);
    mockTasks({ [PROJECT_ID]: [makeTask()] });

    renderApp(member, ['/my-tasks']);

    expect(await screen.findByRole('heading', { name: 'My Tasks' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Build login page' })).toBeInTheDocument();
  });

  it('does not duplicate requests in StrictMode', async () => {
    window.localStorage.setItem(TOKEN_KEY, 'stored-token');
    getCurrentUser.mockResolvedValue(member);
    mockProjects([makeProject()]);
    mockTasks({ [PROJECT_ID]: [makeTask()] });

    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/tasks']}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>
      </StrictMode>,
    );

    expect(await screen.findByRole('link', { name: 'Build login page' })).toBeInTheDocument();
    expect(listProjects).toHaveBeenCalledTimes(1);
    expect(listTasks).toHaveBeenCalledTimes(1);
  });
});
