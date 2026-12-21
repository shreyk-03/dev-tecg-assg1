import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
import { getProject } from './api/projects.js';
import { listUsers } from './api/users.js';
import {
  createTask,
  deleteTask,
  getTask,
  listTasks,
  updateTask,
  updateTaskAssignee,
} from './api/tasks.js';
import { AuthProvider } from './context/AuthContext.jsx';
import { ApiError, apiClient } from './lib/api.js';
import { buildTaskPayload, validateTaskForm } from './lib/tasks.js';

const TOKEN_KEY = 'task_team_access_token';
const TIMESTAMP = '2026-12-20T10:00:00.000Z';
const PROJECT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TASK_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const OTHER_TASK_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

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

const secondMember = {
  ...member,
  id: '66666666-6666-4666-8666-666666666666',
  name: 'Second Member',
  email: 'second@example.com',
};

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

function makeMembership(user, projectId = PROJECT_ID) {
  return {
    id: `membership-${user.id}`,
    projectId,
    userId: user.id,
    joinedAt: '2026-12-20T10:05:00.000Z',
    user,
  };
}

function makeDetails(project, members = [], taskCounts = null) {
  return {
    project: { ...project, members },
    taskCounts: taskCounts ?? { TODO: 2, IN_PROGRESS: 1, COMPLETED: 3, total: 6 },
  };
}

function projectSummary(overrides = {}) {
  return {
    id: PROJECT_ID,
    name: 'Apollo Launch',
    status: 'ACTIVE',
    managerId: manager.id,
    ...overrides,
  };
}

function makeTask(overrides = {}) {
  return {
    id: TASK_ID,
    title: 'Build login page',
    description: 'Create the form and validation',
    status: 'TODO',
    priority: 'HIGH',
    dueDate: '2027-01-10T00:00:00.000Z',
    projectId: PROJECT_ID,
    assignedToId: member.id,
    createdById: manager.id,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    project: projectSummary(),
    assignee: member,
    createdBy: manager,
    ...overrides,
  };
}

function makeListPage(tasks, pagination = {}) {
  return {
    tasks,
    pagination: {
      page: 1,
      limit: 10,
      total: tasks.length,
      totalPages: 1,
      ...pagination,
    },
  };
}

function renderApp(user, initialEntries = ['/projects']) {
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

let originalAdapter;

beforeEach(() => {
  vi.clearAllMocks();
  originalAdapter = apiClient.defaults.adapter;
  getProject.mockResolvedValue(
    makeDetails(makeProject(), [
      makeMembership(manager),
      makeMembership(member),
      makeMembership(secondMember),
    ]),
  );
  listUsers.mockResolvedValue({
    users: [],
    pagination: { page: 1, limit: 100, total: 0, totalPages: 0 },
  });
});

afterEach(() => {
  apiClient.defaults.adapter = originalAdapter;
});

describe('task form helpers', () => {
  it('validates title, priority, due date and assignee membership', () => {
    expect(validateTaskForm({ title: '', status: 'TODO', priority: 'MEDIUM' })).toEqual({
      title: 'Task title is required',
    });

    const errors = validateTaskForm(
      {
        title: 'x'.repeat(201),
        description: 'y'.repeat(2001),
        status: 'BAD',
        priority: 'BAD',
        dueDate: '2026-02-30',
        assignedToId: secondMember.id,
      },
      { eligibleAssigneeIds: [member.id] },
    );
    expect(errors.title).toBe('Task title must be at most 200 characters');
    expect(errors.description).toBe('Description must be at most 2000 characters');
    expect(errors.status).toContain('Status must be one of');
    expect(errors.priority).toContain('Priority must be one of');
    expect(errors.dueDate).toBe('Due date must be a valid date');
    expect(errors.assignedToId).toBe('Selected user is not a project member');

    expect(
      validateTaskForm({
        title: 'Valid task',
        status: 'TODO',
        priority: 'LOW',
        dueDate: '2027-01-10',
        assignedToId: '',
      }),
    ).toEqual({});
  });

  it('builds a payload with null for empty optional fields', () => {
    expect(
      buildTaskPayload({
        title: '  Build login page  ',
        description: '   ',
        status: 'TODO',
        priority: 'HIGH',
        dueDate: '',
        assignedToId: '',
      }),
    ).toEqual({
      title: 'Build login page',
      description: null,
      status: 'TODO',
      priority: 'HIGH',
      dueDate: null,
      assignedToId: null,
    });
  });
});

describe('task list page', () => {
  it('loads tasks and shows the main fields with management actions for an admin', async () => {
    listTasks.mockResolvedValue(makeListPage([makeTask()]));

    renderApp(admin, [`/projects/${PROJECT_ID}/tasks`]);

    expect(await screen.findByRole('heading', { name: 'Tasks' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Build login page' })).toBeInTheDocument();
    expect(screen.getByText('Project: Apollo Launch')).toBeInTheDocument();
    expect(listTasks).toHaveBeenCalledWith(PROJECT_ID, {
      page: 1,
      limit: 10,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });

    const table = screen.getByRole('table');
    expect(within(table).getByText('Create the form and validation')).toBeInTheDocument();
    expect(within(table).getByText('To do')).toBeInTheDocument();
    expect(within(table).getByText('High')).toBeInTheDocument();
    expect(within(table).getByText('Demo Member')).toBeInTheDocument();
    expect(within(table).getByText('member@example.com')).toBeInTheDocument();
    expect(within(table).getByText('Jan 10, 2027')).toBeInTheDocument();
    expect(within(table).getByText('Dec 20, 2026')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'New task' })).toHaveAttribute(
      'href',
      `/projects/${PROJECT_ID}/tasks/new`,
    );
    expect(screen.getAllByRole('link', { name: 'Edit' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
  });

  it('hides create, edit and delete controls for a team member', async () => {
    listTasks.mockResolvedValue(
      makeListPage([makeTask({ assignedToId: null, assignee: null })]),
    );

    renderApp(member, [`/projects/${PROJECT_ID}/tasks`]);

    expect(await screen.findByRole('link', { name: 'Build login page' })).toBeInTheDocument();
    expect(screen.getByText('Unassigned')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New task' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'View' })).toHaveLength(1);
  });

  it('shows an empty state when the project has no tasks', async () => {
    listTasks.mockResolvedValue(makeListPage([]));

    renderApp(manager, [`/projects/${PROJECT_ID}/tasks`]);

    expect(await screen.findByRole('heading', { name: 'No tasks found' })).toBeInTheDocument();
    expect(screen.getByText('Create the first task for this project.')).toBeInTheDocument();
  });

  it('shows an empty state message for a team member', async () => {
    listTasks.mockResolvedValue(makeListPage([]));

    renderApp(member, [`/projects/${PROJECT_ID}/tasks`]);

    expect(await screen.findByRole('heading', { name: 'No tasks found' })).toBeInTheDocument();
    expect(screen.getByText('This project has no tasks yet.')).toBeInTheDocument();
  });

  it('shows an API error and retries loading', async () => {
    const user = userEvent.setup();
    listTasks.mockRejectedValueOnce(
      new ApiError('Cannot reach the server. Make sure the backend is running.', { status: 0 }),
    );
    listTasks.mockResolvedValueOnce(makeListPage([makeTask()]));

    renderApp(manager, [`/projects/${PROJECT_ID}/tasks`]);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cannot reach the server. Make sure the backend is running.',
    );
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('link', { name: 'Build login page' })).toBeInTheDocument();
    expect(listTasks).toHaveBeenCalledTimes(2);
  });

  it('shows an error when the project cannot be loaded', async () => {
    getProject.mockRejectedValueOnce(new ApiError('Project not found.', { status: 404 }));

    renderApp(manager, [`/projects/${PROJECT_ID}/tasks`]);

    expect(await screen.findByRole('alert')).toHaveTextContent('Project not found.');
    expect(screen.getByRole('link', { name: 'Back to projects' })).toBeInTheDocument();
    expect(listTasks).not.toHaveBeenCalled();
  });

  it('sends search, filters, sorting and pagination to the API', async () => {
    const user = userEvent.setup();
    listTasks.mockResolvedValue(
      makeListPage([makeTask()], { page: 1, total: 15, totalPages: 2 }),
    );

    renderApp(manager, [`/projects/${PROJECT_ID}/tasks`]);
    await screen.findByRole('link', { name: 'Build login page' });

    await user.type(screen.getByLabelText('Search tasks'), 'login');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() =>
      expect(listTasks).toHaveBeenLastCalledWith(PROJECT_ID, {
        page: 1,
        limit: 10,
        sortBy: 'createdAt',
        sortOrder: 'desc',
        search: 'login',
      }),
    );

    await user.selectOptions(screen.getByLabelText('Status'), 'IN_PROGRESS');
    await waitFor(() =>
      expect(listTasks).toHaveBeenLastCalledWith(PROJECT_ID, {
        page: 1,
        limit: 10,
        sortBy: 'createdAt',
        sortOrder: 'desc',
        search: 'login',
        status: 'IN_PROGRESS',
      }),
    );

    await user.selectOptions(screen.getByLabelText('Priority'), 'URGENT');
    await waitFor(() =>
      expect(listTasks).toHaveBeenLastCalledWith(PROJECT_ID, {
        page: 1,
        limit: 10,
        sortBy: 'createdAt',
        sortOrder: 'desc',
        search: 'login',
        status: 'IN_PROGRESS',
        priority: 'URGENT',
      }),
    );

    await user.selectOptions(screen.getByLabelText('Assignee'), member.id);
    await waitFor(() =>
      expect(listTasks).toHaveBeenLastCalledWith(PROJECT_ID, {
        page: 1,
        limit: 10,
        sortBy: 'createdAt',
        sortOrder: 'desc',
        search: 'login',
        status: 'IN_PROGRESS',
        priority: 'URGENT',
        assignedToId: member.id,
      }),
    );

    await user.selectOptions(screen.getByLabelText('Sort by'), 'dueDate');
    await user.selectOptions(screen.getByLabelText('Sort order'), 'asc');
    await waitFor(() =>
      expect(listTasks).toHaveBeenLastCalledWith(PROJECT_ID, {
        page: 1,
        limit: 10,
        sortBy: 'dueDate',
        sortOrder: 'asc',
        search: 'login',
        status: 'IN_PROGRESS',
        priority: 'URGENT',
        assignedToId: member.id,
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(listTasks).toHaveBeenLastCalledWith(PROJECT_ID, {
        page: 2,
        limit: 10,
        sortBy: 'dueDate',
        sortOrder: 'asc',
        search: 'login',
        status: 'IN_PROGRESS',
        priority: 'URGENT',
        assignedToId: member.id,
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Clear task filters' }));
    await waitFor(() =>
      expect(listTasks).toHaveBeenLastCalledWith(PROJECT_ID, {
        page: 1,
        limit: 10,
        sortBy: 'createdAt',
        sortOrder: 'desc',
      }),
    );
  });

  it('deletes a task from the list after confirmation', async () => {
    const user = userEvent.setup();
    listTasks.mockResolvedValueOnce(makeListPage([makeTask()]));
    listTasks.mockResolvedValueOnce(makeListPage([]));
    deleteTask.mockResolvedValue({ id: TASK_ID });

    renderApp(admin, [`/projects/${PROJECT_ID}/tasks`]);
    await screen.findByRole('link', { name: 'Build login page' });

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText('Delete "Build login page"? This cannot be undone.'),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Delete task' }));

    await waitFor(() => expect(deleteTask).toHaveBeenCalledWith(TASK_ID));
    expect(await screen.findByText('Task "Build login page" was deleted.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'No tasks found' })).toBeInTheDocument();
  });

  it('shows a delete error in the dialog and keeps the task', async () => {
    const user = userEvent.setup();
    listTasks.mockResolvedValueOnce(makeListPage([makeTask()]));
    deleteTask.mockRejectedValueOnce(
      new ApiError('You do not have permission to access this resource.', { status: 403 }),
    );

    renderApp(manager, [`/projects/${PROJECT_ID}/tasks`]);
    await screen.findByRole('link', { name: 'Build login page' });

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete task' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'You do not have permission to access this resource.',
    );
    expect(screen.getByRole('link', { name: 'Build login page' })).toBeInTheDocument();
  });

  it('paginates to the next page and back to the previous page', async () => {
    const user = userEvent.setup();
    listTasks.mockResolvedValueOnce(
      makeListPage([makeTask()], { page: 1, total: 15, totalPages: 2 }),
    );
    listTasks.mockResolvedValueOnce(
      makeListPage([makeTask()], { page: 2, total: 15, totalPages: 2 }),
    );

    renderApp(manager, [`/projects/${PROJECT_ID}/tasks`]);
    await screen.findByRole('link', { name: 'Build login page' });
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(listTasks).toHaveBeenLastCalledWith(PROJECT_ID, {
        page: 2,
        limit: 10,
        sortBy: 'createdAt',
        sortOrder: 'desc',
      }),
    );
    expect(await screen.findByText('Page 2 of 2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Previous' }));
    await waitFor(() =>
      expect(listTasks).toHaveBeenLastCalledWith(PROJECT_ID, {
        page: 1,
        limit: 10,
        sortBy: 'createdAt',
        sortOrder: 'desc',
      }),
    );
  });
});

describe('task details page', () => {
  it('shows task and project details with management actions for an admin', async () => {
    getTask.mockResolvedValue(makeTask());

    renderApp(admin, [`/tasks/${TASK_ID}`]);

    expect(
      await screen.findByRole('heading', { name: 'Build login page' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Create the form and validation')).toBeInTheDocument();
    expect(screen.getByText('Jan 10, 2027')).toBeInTheDocument();
    expect(screen.getByText('member@example.com')).toBeInTheDocument();
    expect(screen.getByText('Manager User')).toBeInTheDocument();
    expect(screen.getByText('manager@example.com')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Apollo Launch' })).toHaveAttribute(
      'href',
      `/projects/${PROJECT_ID}`,
    );
    expect(screen.getByRole('link', { name: 'Back to project tasks' })).toHaveAttribute(
      'href',
      `/projects/${PROJECT_ID}/tasks`,
    );
    expect(screen.getByRole('link', { name: 'Edit task' })).toHaveAttribute(
      'href',
      `/tasks/${TASK_ID}/edit`,
    );
    expect(screen.getByRole('button', { name: 'Delete task' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Update assignee' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Update status' })).toBeInTheDocument();
    expect(
      await screen.findByRole('option', { name: 'Second Member (second@example.com)' }),
    ).toBeInTheDocument();
  });

  it('lets the assigned team member update only the status', async () => {
    const user = userEvent.setup();
    const updated = makeTask({ status: 'COMPLETED' });
    getTask.mockResolvedValue(makeTask());
    updateTask.mockResolvedValue(updated);

    renderApp(member, [`/tasks/${TASK_ID}`]);

    expect(
      await screen.findByRole('heading', { name: 'Build login page' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit task' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete task' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Update assignee' })).not.toBeInTheDocument();
    expect(getProject).not.toHaveBeenCalled();

    await user.selectOptions(screen.getByLabelText('Status'), 'COMPLETED');
    await user.click(screen.getByRole('button', { name: 'Update status' }));

    await waitFor(() => expect(updateTask).toHaveBeenCalledWith(TASK_ID, { status: 'COMPLETED' }));
    expect(updateTask.mock.calls[0][1]).toEqual({ status: 'COMPLETED' });
    expect(await screen.findByText('Task status updated.')).toBeInTheDocument();
  });

  it('shows backend status errors to the assigned team member', async () => {
    const user = userEvent.setup();
    getTask.mockResolvedValue(makeTask());
    updateTask.mockRejectedValueOnce(
      new ApiError('You do not have permission to access this resource.', { status: 403 }),
    );

    renderApp(member, [`/tasks/${TASK_ID}`]);
    await screen.findByRole('heading', { name: 'Build login page' });

    await user.selectOptions(screen.getByLabelText('Status'), 'IN_PROGRESS');
    await user.click(screen.getByRole('button', { name: 'Update status' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You do not have permission to access this resource.',
    );
  });

  it('hides status editing from a team member who is not assigned', async () => {
    getTask.mockResolvedValue(
      makeTask({ assignedToId: secondMember.id, assignee: secondMember }),
    );

    renderApp(member, [`/tasks/${TASK_ID}`]);

    expect(
      await screen.findByRole('heading', { name: 'Build login page' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Update status' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit task' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete task' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Update assignee' })).not.toBeInTheDocument();
  });

  it('shows a missing or forbidden task error', async () => {
    getTask.mockRejectedValueOnce(new ApiError('Task not found.', { status: 404 }));

    renderApp(member, [`/tasks/${TASK_ID}`]);

    expect(await screen.findByRole('alert')).toHaveTextContent('Task not found.');
    expect(screen.getByRole('link', { name: 'Back to projects' })).toBeInTheDocument();
  });

  it('assigns and unassigns a task', async () => {
    const user = userEvent.setup();
    const assigned = makeTask({
      assignedToId: secondMember.id,
      assignee: secondMember,
    });
    const unassigned = makeTask({ assignedToId: null, assignee: null });
    getTask.mockResolvedValue(makeTask());
    updateTaskAssignee.mockResolvedValueOnce(assigned);
    updateTaskAssignee.mockResolvedValueOnce(unassigned);

    renderApp(manager, [`/tasks/${TASK_ID}`]);
    await screen.findByRole('heading', { name: 'Build login page' });
    await screen.findByRole('option', { name: 'Second Member (second@example.com)' });

    await user.selectOptions(screen.getByLabelText('Assignee'), secondMember.id);
    await user.click(screen.getByRole('button', { name: 'Update assignee' }));

    await waitFor(() =>
      expect(updateTaskAssignee).toHaveBeenCalledWith(TASK_ID, secondMember.id),
    );
    expect(await screen.findByText('Task assigned to Second Member.')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Assignee'), '');
    await user.click(screen.getByRole('button', { name: 'Update assignee' }));

    await waitFor(() => expect(updateTaskAssignee).toHaveBeenLastCalledWith(TASK_ID, null));
    expect(await screen.findByText('Task unassigned.')).toBeInTheDocument();
  });

  it('shows an invalid assignee error from the backend', async () => {
    const user = userEvent.setup();
    getTask.mockResolvedValue(makeTask());
    updateTaskAssignee.mockRejectedValueOnce(
      new ApiError('Validation failed', {
        status: 400,
        errors: [{ path: 'assignedToId', message: 'Selected user is not a project member' }],
      }),
    );

    renderApp(admin, [`/tasks/${TASK_ID}`]);
    await screen.findByRole('heading', { name: 'Build login page' });
    await screen.findByRole('option', { name: 'Second Member (second@example.com)' });

    await user.selectOptions(screen.getByLabelText('Assignee'), secondMember.id);
    await user.click(screen.getByRole('button', { name: 'Update assignee' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Selected user is not a project member',
    );
  });

  it('deletes a task after confirmation and returns to the task list', async () => {
    const user = userEvent.setup();
    getTask.mockResolvedValue(makeTask());
    deleteTask.mockResolvedValue({ id: TASK_ID });
    listTasks.mockResolvedValue(makeListPage([]));

    renderApp(manager, [`/tasks/${TASK_ID}`]);
    await screen.findByRole('heading', { name: 'Build login page' });

    await user.click(screen.getByRole('button', { name: 'Delete task' }));
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText('Delete "Build login page"? This cannot be undone.'),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Delete task' }));

    await waitFor(() => expect(deleteTask).toHaveBeenCalledWith(TASK_ID));
    expect(await screen.findByRole('heading', { name: 'Tasks' })).toBeInTheDocument();
    expect(screen.getByText('Task "Build login page" was deleted.')).toBeInTheDocument();
    expect(listTasks).toHaveBeenCalledWith(PROJECT_ID, {
      page: 1,
      limit: 10,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });
  });

  it('shows a delete error in the dialog when deletion fails', async () => {
    const user = userEvent.setup();
    getTask.mockResolvedValue(makeTask());
    deleteTask.mockRejectedValueOnce(new ApiError('Task not found.', { status: 404 }));

    renderApp(manager, [`/tasks/${TASK_ID}`]);
    await screen.findByRole('heading', { name: 'Build login page' });

    await user.click(screen.getByRole('button', { name: 'Delete task' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete task' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Task not found.');
    expect(screen.getByRole('heading', { name: 'Build login page' })).toBeInTheDocument();
  });
});

describe('task create and edit pages', () => {
  it('creates a task as the project manager', async () => {
    const user = userEvent.setup();
    const created = makeTask({
      id: OTHER_TASK_ID,
      title: 'Write tests',
      description: 'Cover the API',
      status: 'IN_PROGRESS',
      priority: 'URGENT',
      dueDate: '2027-02-01T00:00:00.000Z',
      assignedToId: secondMember.id,
      assignee: secondMember,
    });
    createTask.mockResolvedValue(created);
    getTask.mockResolvedValue(created);

    renderApp(manager, [`/projects/${PROJECT_ID}/tasks/new`]);

    expect(await screen.findByRole('heading', { name: 'New task' })).toBeInTheDocument();
    await screen.findByRole('option', { name: 'Second Member (second@example.com)' });

    await user.type(screen.getByLabelText('Task title'), 'Write tests');
    await user.type(screen.getByLabelText('Description'), 'Cover the API');
    await user.selectOptions(screen.getByLabelText('Status'), 'IN_PROGRESS');
    await user.selectOptions(screen.getByLabelText('Priority'), 'URGENT');
    await user.selectOptions(screen.getByLabelText('Assignee'), secondMember.id);
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2027-02-01' } });
    await user.click(screen.getByRole('button', { name: 'Create task' }));

    await waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(PROJECT_ID, {
        title: 'Write tests',
        description: 'Cover the API',
        status: 'IN_PROGRESS',
        priority: 'URGENT',
        dueDate: '2027-02-01',
        assignedToId: secondMember.id,
      }),
    );
    expect(await screen.findByRole('heading', { name: 'Write tests' })).toBeInTheDocument();
    expect(screen.getByText('Task created successfully.')).toBeInTheDocument();
  });

  it('validates the create form before calling the API', async () => {
    const user = userEvent.setup();

    renderApp(admin, [`/projects/${PROJECT_ID}/tasks/new`]);
    await screen.findByRole('heading', { name: 'New task' });

    await user.click(screen.getByRole('button', { name: 'Create task' }));
    expect(screen.getByText('Task title is required')).toBeInTheDocument();
    expect(createTask).not.toHaveBeenCalled();
  });

  it('shows a permission error from the backend on create', async () => {
    const user = userEvent.setup();
    createTask.mockRejectedValueOnce(
      new ApiError('You do not have permission to access this resource.', { status: 403 }),
    );

    renderApp(manager, [`/projects/${PROJECT_ID}/tasks/new`]);
    await screen.findByRole('heading', { name: 'New task' });

    await user.type(screen.getByLabelText('Task title'), 'Forbidden task');
    await user.click(screen.getByRole('button', { name: 'Create task' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You do not have permission to access this resource.',
    );
  });

  it('shows backend field errors on create', async () => {
    const user = userEvent.setup();
    createTask.mockRejectedValueOnce(
      new ApiError('Validation failed', {
        status: 400,
        errors: [
          { path: 'dueDate', message: 'Due date must be a valid ISO date' },
          { path: 'assignedToId', message: 'Selected user is not a project member' },
        ],
      }),
    );

    renderApp(manager, [`/projects/${PROJECT_ID}/tasks/new`]);
    await screen.findByRole('heading', { name: 'New task' });
    await screen.findByRole('option', { name: 'Second Member (second@example.com)' });

    await user.type(screen.getByLabelText('Task title'), 'Task with bad fields');
    await user.selectOptions(screen.getByLabelText('Assignee'), member.id);
    await user.click(screen.getByRole('button', { name: 'Create task' }));

    expect(await screen.findByText('Due date must be a valid ISO date')).toBeInTheDocument();
    expect(
      screen.getByText('Selected user is not a project member'),
    ).toBeInTheDocument();
  });

  it('blocks a manager who does not manage the project from creating tasks', async () => {
    getProject.mockResolvedValue(
      makeDetails(makeProject({ managerId: otherManager.id, manager: otherManager }), [
        makeMembership(manager),
      ]),
    );

    renderApp(manager, [`/projects/${PROJECT_ID}/tasks/new`]);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You do not have permission to create tasks in this project.',
    );
    expect(screen.queryByRole('button', { name: 'Create task' })).not.toBeInTheDocument();
  });

  it('redirects a team member away from the create task route', async () => {
    renderApp(member, [`/projects/${PROJECT_ID}/tasks/new`]);

    expect(
      await screen.findByRole('heading', { name: 'Welcome, Demo Member' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'New task' })).not.toBeInTheDocument();
  });

  it('edits a task as an admin with pre-filled values', async () => {
    const user = userEvent.setup();
    const original = makeTask();
    const updated = makeTask({
      title: 'Build login page and tests',
      status: 'IN_PROGRESS',
      priority: 'URGENT',
      dueDate: '2027-01-15T00:00:00.000Z',
      assignedToId: secondMember.id,
      assignee: secondMember,
    });
    getTask.mockReset();
    getTask.mockResolvedValueOnce(original).mockResolvedValue(updated);
    updateTask.mockResolvedValue(updated);

    renderApp(admin, [`/tasks/${TASK_ID}/edit`]);

    expect(await screen.findByRole('heading', { name: 'Edit task' })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByLabelText('Task title')).toHaveValue('Build login page'),
    );
    expect(screen.getByLabelText('Description')).toHaveValue('Create the form and validation');
    expect(screen.getByLabelText('Status')).toHaveValue('TODO');
    expect(screen.getByLabelText('Priority')).toHaveValue('HIGH');
    expect(screen.getByLabelText('Assignee')).toHaveValue(member.id);
    expect(screen.getByLabelText('Due date')).toHaveValue('2027-01-10');

    await user.clear(screen.getByLabelText('Task title'));
    await user.type(screen.getByLabelText('Task title'), 'Build login page and tests');
    await user.selectOptions(screen.getByLabelText('Status'), 'IN_PROGRESS');
    await user.selectOptions(screen.getByLabelText('Priority'), 'URGENT');
    await user.selectOptions(screen.getByLabelText('Assignee'), secondMember.id);
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2027-01-15' } });
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() =>
      expect(updateTask).toHaveBeenCalledWith(TASK_ID, {
        title: 'Build login page and tests',
        description: 'Create the form and validation',
        status: 'IN_PROGRESS',
        priority: 'URGENT',
        dueDate: '2027-01-15',
        assignedToId: secondMember.id,
      }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Build login page and tests' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Task updated successfully.')).toBeInTheDocument();
  });

  it('shows a 404 load error on the edit page', async () => {
    getTask.mockRejectedValueOnce(new ApiError('Task not found.', { status: 404 }));

    renderApp(manager, [`/tasks/${TASK_ID}/edit`]);

    expect(await screen.findByRole('alert')).toHaveTextContent('Task not found.');
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
  });

  it('blocks a manager who does not manage the task project from editing', async () => {
    getTask.mockResolvedValue(
      makeTask({ project: projectSummary({ managerId: otherManager.id }) }),
    );

    renderApp(manager, [`/tasks/${TASK_ID}/edit`]);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You do not have permission to edit this task.',
    );
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
  });

  it('redirects a team member away from the edit task route', async () => {
    renderApp(member, [`/tasks/${TASK_ID}/edit`]);

    expect(
      await screen.findByRole('heading', { name: 'Welcome, Demo Member' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Edit task' })).not.toBeInTheDocument();
    expect(getTask).not.toHaveBeenCalled();
  });
});

describe('project details task integration', () => {
  it('shows task counts and task links to an admin without extra project calls', async () => {
    renderApp(admin, [`/projects/${PROJECT_ID}`]);

    expect(await screen.findByRole('heading', { name: 'Apollo Launch' })).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('6')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View tasks' })).toHaveAttribute(
      'href',
      `/projects/${PROJECT_ID}/tasks`,
    );
    expect(screen.getByRole('link', { name: 'New task' })).toHaveAttribute(
      'href',
      `/projects/${PROJECT_ID}/tasks/new`,
    );
    expect(screen.getByRole('heading', { name: 'Members (3)' })).toBeInTheDocument();
    expect(getProject).toHaveBeenCalledTimes(1);
  });

  it('shows the project task link but no create action to a team member', async () => {
    renderApp(member, [`/projects/${PROJECT_ID}`]);

    expect(await screen.findByRole('heading', { name: 'Apollo Launch' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View tasks' })).toHaveAttribute(
      'href',
      `/projects/${PROJECT_ID}/tasks`,
    );
    expect(screen.queryByRole('link', { name: 'New task' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Task summary' })).toBeInTheDocument();
  });
});
