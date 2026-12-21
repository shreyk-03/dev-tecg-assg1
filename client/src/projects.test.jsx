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

import App from './App.jsx';
import { getCurrentUser } from './api/auth.js';
import {
  addProjectMember,
  createProject,
  deleteProject,
  getProject,
  listProjects,
  removeProjectMember,
  updateProject,
} from './api/projects.js';
import { listUsers } from './api/users.js';
import { AuthProvider } from './context/AuthContext.jsx';
import { ApiError, apiClient } from './lib/api.js';

const TOKEN_KEY = 'task_team_access_token';
const TIMESTAMP = '2026-12-20T10:00:00.000Z';
const PROJECT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_PROJECT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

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
  originalAdapter = apiClient.defaults.adapter;
});

afterEach(() => {
  apiClient.defaults.adapter = originalAdapter;
});

describe('project list page', () => {
  it('shows the main project fields and hides management actions for a team member', async () => {
    listProjects.mockResolvedValue({
      projects: [
        makeProject(),
        makeProject({
          id: OTHER_PROJECT_ID,
          name: 'Beta Review',
          description: null,
          status: 'PLANNING',
          managerId: otherManager.id,
          manager: otherManager,
          startDate: null,
          endDate: null,
        }),
      ],
      pagination: { page: 1, limit: 10, total: 12, totalPages: 2 },
    });

    renderApp(member);

    expect(await screen.findByRole('heading', { name: 'Projects' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Apollo Launch' })).toBeInTheDocument();
    expect(listProjects).toHaveBeenCalledWith({
      page: 1,
      limit: 10,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });

    const table = screen.getByRole('table');
    expect(within(table).getByText('Website relaunch project')).toBeInTheDocument();
    expect(within(table).getByText('Active')).toBeInTheDocument();
    expect(within(table).getByText('Planning')).toBeInTheDocument();
    expect(within(table).getByText('Manager User')).toBeInTheDocument();
    expect(within(table).getByText('manager@example.com')).toBeInTheDocument();
    expect(within(table).getByText('Other Manager')).toBeInTheDocument();
    expect(within(table).getByText('Dec 1, 2026')).toBeInTheDocument();
    expect(within(table).getByText('Jan 15, 2027')).toBeInTheDocument();
    expect(within(table).getAllByText('—').length).toBeGreaterThan(0);
    expect(within(table).getAllByRole('link', { name: 'View' })).toHaveLength(2);

    expect(screen.queryByRole('link', { name: 'New project' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
  });

  it('shows management actions only for projects a manager can manage', async () => {
    listProjects.mockResolvedValue({
      projects: [
        makeProject(),
        makeProject({
          id: OTHER_PROJECT_ID,
          name: 'Other Project',
          managerId: otherManager.id,
          manager: otherManager,
        }),
      ],
      pagination: { page: 1, limit: 10, total: 2, totalPages: 1 },
    });

    renderApp(manager);

    expect(await screen.findByRole('link', { name: 'Apollo Launch' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New project' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Edit' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(1);
  });

  it('sends search, status, sort and page changes to the API', async () => {
    const user = userEvent.setup();
    listProjects.mockResolvedValue({
      projects: [makeProject()],
      pagination: { page: 1, limit: 10, total: 15, totalPages: 2 },
    });

    renderApp(admin);
    await screen.findByRole('link', { name: 'Apollo Launch' });

    await user.type(screen.getByLabelText('Search projects'), 'apollo');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() =>
      expect(listProjects).toHaveBeenLastCalledWith({
        page: 1,
        limit: 10,
        sortBy: 'createdAt',
        sortOrder: 'desc',
        search: 'apollo',
      }),
    );

    await user.selectOptions(screen.getByLabelText('Status'), 'ACTIVE');
    await waitFor(() =>
      expect(listProjects).toHaveBeenLastCalledWith({
        page: 1,
        limit: 10,
        sortBy: 'createdAt',
        sortOrder: 'desc',
        search: 'apollo',
        status: 'ACTIVE',
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(listProjects).toHaveBeenLastCalledWith({
        page: 2,
        limit: 10,
        sortBy: 'createdAt',
        sortOrder: 'desc',
        search: 'apollo',
        status: 'ACTIVE',
      }),
    );

    await user.selectOptions(screen.getByLabelText('Sort by'), 'name');
    await user.selectOptions(screen.getByLabelText('Sort order'), 'asc');
    await waitFor(() =>
      expect(listProjects).toHaveBeenLastCalledWith({
        page: 1,
        limit: 10,
        sortBy: 'name',
        sortOrder: 'asc',
        search: 'apollo',
        status: 'ACTIVE',
      }),
    );
  });

  it('clears the search and status filter', async () => {
    const user = userEvent.setup();
    listProjects.mockResolvedValue({
      projects: [makeProject()],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });

    renderApp(member);
    await screen.findByRole('link', { name: 'Apollo Launch' });

    await user.type(screen.getByLabelText('Search projects'), 'apollo');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(listProjects).toHaveBeenCalledTimes(2));

    await user.click(screen.getByRole('button', { name: 'Clear search and status filter' }));
    await waitFor(() =>
      expect(listProjects).toHaveBeenLastCalledWith({
        page: 1,
        limit: 10,
        sortBy: 'createdAt',
        sortOrder: 'desc',
      }),
    );
    expect(screen.getByLabelText('Search projects')).toHaveValue('');
  });

  it('shows an error with a retry action when loading fails', async () => {
    const user = userEvent.setup();
    listProjects.mockRejectedValueOnce(
      new ApiError('Cannot reach the server. Make sure the backend is running.', { status: 0 }),
    );
    listProjects.mockResolvedValueOnce({
      projects: [makeProject()],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });

    renderApp(member);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cannot reach the server. Make sure the backend is running.',
    );
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('link', { name: 'Apollo Launch' })).toBeInTheDocument();
    expect(listProjects).toHaveBeenCalledTimes(2);
  });

  it('shows an empty state when no projects match', async () => {
    listProjects.mockResolvedValue({
      projects: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
    });

    renderApp(admin);

    expect(await screen.findByRole('heading', { name: 'No projects found' })).toBeInTheDocument();
    expect(screen.getByText('Create your first project to get started.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New project' })).toBeInTheDocument();
  });

  it('deletes a project from the list after confirmation', async () => {
    const user = userEvent.setup();
    listProjects.mockResolvedValueOnce({
      projects: [makeProject()],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    listProjects.mockResolvedValueOnce({
      projects: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
    });
    deleteProject.mockResolvedValue({ id: PROJECT_ID });

    renderApp(admin);
    await screen.findByRole('link', { name: 'Apollo Launch' });

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText('Delete "Apollo Launch"? This cannot be undone.'),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Delete project' }));

    await waitFor(() => expect(deleteProject).toHaveBeenCalledWith(PROJECT_ID));
    expect(
      await screen.findByText('Project "Apollo Launch" was deleted.'),
    ).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'No projects found' })).toBeInTheDocument();
  });
});

describe('project form page', () => {
  it('creates a project as an admin with a chosen manager', async () => {
    const user = userEvent.setup();
    listUsers.mockResolvedValue({
      users: [admin, manager],
      pagination: { page: 1, limit: 100, total: 2, totalPages: 1 },
    });
    const created = makeProject({
      name: 'New Apollo',
      description: 'Fresh project',
      status: 'PLANNING',
      startDate: '2027-01-01T00:00:00.000Z',
      endDate: '2027-02-01T00:00:00.000Z',
    });
    createProject.mockResolvedValue(created);
    getProject.mockResolvedValue(makeDetails(created, [makeMembership(manager)]));

    renderApp(admin, ['/projects/new']);

    expect(await screen.findByRole('heading', { name: 'New project' })).toBeInTheDocument();
    await screen.findByRole('option', { name: 'Manager User (manager@example.com)' });

    await user.type(screen.getByLabelText('Project name'), 'New Apollo');
    await user.type(screen.getByLabelText('Description'), 'Fresh project');
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2027-01-01' } });
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2027-02-01' } });
    await user.selectOptions(screen.getByLabelText('Project manager'), manager.id);
    await user.click(screen.getByRole('button', { name: 'Create project' }));

    await waitFor(() =>
      expect(createProject).toHaveBeenCalledWith({
        name: 'New Apollo',
        description: 'Fresh project',
        status: 'PLANNING',
        startDate: '2027-01-01',
        endDate: '2027-02-01',
        managerId: manager.id,
      }),
    );
    expect(await screen.findByRole('heading', { name: 'New Apollo' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Project created successfully.');
  });

  it('validates the project form before calling the API', async () => {
    const user = userEvent.setup();
    listUsers.mockResolvedValue({
      users: [admin, manager],
      pagination: { page: 1, limit: 100, total: 2, totalPages: 1 },
    });

    renderApp(admin, ['/projects/new']);
    await screen.findByRole('heading', { name: 'New project' });

    await user.click(screen.getByRole('button', { name: 'Create project' }));
    expect(screen.getByText('Project name is required')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Project name'), 'A');
    await user.click(screen.getByRole('button', { name: 'Create project' }));
    expect(screen.getByText('Project name must be at least 2 characters')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Project name'), 'pollo');
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2027-03-10' } });
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2027-03-01' } });
    await user.click(screen.getByRole('button', { name: 'Create project' }));
    expect(screen.getByText('End date cannot be earlier than start date')).toBeInTheDocument();

    expect(createProject).not.toHaveBeenCalled();
  });

  it('shows field errors from the backend response', async () => {
    const user = userEvent.setup();
    listUsers.mockResolvedValue({
      users: [admin, manager],
      pagination: { page: 1, limit: 100, total: 2, totalPages: 1 },
    });
    createProject.mockRejectedValue(
      new ApiError('Validation failed', {
        status: 400,
        errors: [{ path: 'managerId', message: 'Selected manager is not active' }],
      }),
    );

    renderApp(admin, ['/projects/new']);
    await screen.findByRole('heading', { name: 'New project' });
    await user.type(screen.getByLabelText('Project name'), 'Apollo Two');
    await user.click(screen.getByRole('button', { name: 'Create project' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Validation failed');
    expect(screen.getByText('Selected manager is not active')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'New project' })).toBeInTheDocument();
  });

  it('creates a project as a manager without sending a manager ID', async () => {
    const user = userEvent.setup();
    const created = makeProject({
      name: 'Team Project',
      description: null,
      startDate: null,
      endDate: null,
    });
    createProject.mockResolvedValue(created);
    getProject.mockResolvedValue(makeDetails(created, [makeMembership(manager)]));

    renderApp(manager, ['/projects/new']);

    await screen.findByRole('heading', { name: 'New project' });
    expect(screen.queryByLabelText('Project manager')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Project name'), 'Team Project');
    await user.click(screen.getByRole('button', { name: 'Create project' }));

    await waitFor(() => expect(createProject).toHaveBeenCalledTimes(1));
    const payload = createProject.mock.calls[0][0];
    expect(payload).toEqual({
      name: 'Team Project',
      description: null,
      status: 'PLANNING',
      startDate: null,
      endDate: null,
    });
    expect(payload).not.toHaveProperty('managerId');
    expect(listUsers).not.toHaveBeenCalled();
    expect(await screen.findByRole('heading', { name: 'Team Project' })).toBeInTheDocument();
  });

  it('lets an admin edit a project and change the manager', async () => {
    const user = userEvent.setup();
    const project = makeProject();
    const updated = {
      ...project,
      name: 'Apollo Phase 2',
      managerId: otherManager.id,
      manager: otherManager,
    };
    getProject.mockResolvedValueOnce(makeDetails(project, [makeMembership(manager)]));
    getProject.mockResolvedValueOnce(
      makeDetails(updated, [makeMembership(manager), makeMembership(otherManager)]),
    );
    listUsers.mockResolvedValue({
      users: [admin, manager, otherManager],
      pagination: { page: 1, limit: 100, total: 3, totalPages: 1 },
    });
    updateProject.mockResolvedValue(updated);

    renderApp(admin, [`/projects/${PROJECT_ID}/edit`]);

    expect(await screen.findByRole('heading', { name: 'Edit project' })).toBeInTheDocument();
    expect(await screen.findByLabelText('Project name')).toHaveValue('Apollo Launch');
    expect(screen.getByLabelText('Description')).toHaveValue('Website relaunch project');
    expect(screen.getByLabelText('Status')).toHaveValue('ACTIVE');
    expect(screen.getByLabelText('Start date')).toHaveValue('2026-12-01');
    expect(screen.getByLabelText('End date')).toHaveValue('2027-01-15');
    await screen.findByRole('option', { name: 'Other Manager (other@example.com)' });

    await user.clear(screen.getByLabelText('Project name'));
    await user.type(screen.getByLabelText('Project name'), 'Apollo Phase 2');
    await user.selectOptions(screen.getByLabelText('Project manager'), otherManager.id);
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() =>
      expect(updateProject).toHaveBeenCalledWith(PROJECT_ID, {
        name: 'Apollo Phase 2',
        description: 'Website relaunch project',
        status: 'ACTIVE',
        startDate: '2026-12-01',
        endDate: '2027-01-15',
        managerId: otherManager.id,
      }),
    );
    expect(await screen.findByRole('heading', { name: 'Apollo Phase 2' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Project updated successfully.');
  });

  it('blocks a manager who does not manage the project from editing it', async () => {
    const project = makeProject();
    getProject.mockResolvedValue(makeDetails(project, [makeMembership(manager)]));

    renderApp(otherManager, [`/projects/${PROJECT_ID}/edit`]);

    expect(
      await screen.findByText('You do not have permission to edit this project.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
    expect(updateProject).not.toHaveBeenCalled();
  });

  it('shows the project load error on the edit page', async () => {
    getProject.mockRejectedValue(new ApiError('Project not found.', { status: 404 }));

    renderApp(admin, [`/projects/${PROJECT_ID}/edit`]);

    expect(await screen.findByRole('alert')).toHaveTextContent('Project not found.');
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
  });
});

describe('project details page', () => {
  it('shows details, task counts and members without management actions for a team member', async () => {
    getProject.mockResolvedValue(
      makeDetails(makeProject(), [makeMembership(manager), makeMembership(member)]),
    );

    renderApp(member, [`/projects/${PROJECT_ID}`]);

    expect(await screen.findByRole('heading', { name: 'Apollo Launch' })).toBeInTheDocument();
    expect(screen.getByText('Website relaunch project')).toBeInTheDocument();
    expect(screen.getAllByText('Manager User').length).toBeGreaterThan(0);
    const memberList = screen.getByRole('list');
    expect(within(memberList).getByText('Demo Member')).toBeInTheDocument();
    expect(within(memberList).getByText('Manager User')).toBeInTheDocument();
    expect(screen.getByText('Jan 15, 2027')).toBeInTheDocument();
    expect(screen.getByText('To do')).toBeInTheDocument();
    expect(screen.getByText('In progress')).toBeInTheDocument();
    expect(screen.getByText('Completed')).toBeInTheDocument();
    expect(screen.getByText('Total')).toBeInTheDocument();
    expect(screen.getByText('Members (2)')).toBeInTheDocument();
    expect(getProject).toHaveBeenCalledWith(PROJECT_ID);

    expect(screen.queryByRole('link', { name: 'Edit project' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete project' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Add a member' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
    expect(listUsers).not.toHaveBeenCalled();
  });

  it('lets the project manager add and remove members, but not remove the manager', async () => {
    const user = userEvent.setup();
    getProject.mockResolvedValue(
      makeDetails(makeProject(), [makeMembership(manager), makeMembership(member)]),
    );
    addProjectMember.mockResolvedValue(makeMembership(secondMember));
    removeProjectMember.mockResolvedValue({ userId: member.id });

    renderApp(manager, [`/projects/${PROJECT_ID}`]);

    expect(await screen.findByRole('heading', { name: 'Apollo Launch' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Remove Manager User' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit project' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete project' })).toBeInTheDocument();
    expect(listUsers).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('User ID'), secondMember.id);
    await user.click(screen.getByRole('button', { name: 'Add member' }));

    await waitFor(() =>
      expect(addProjectMember).toHaveBeenCalledWith(PROJECT_ID, secondMember.id),
    );
    expect(await screen.findByText('Second Member')).toBeInTheDocument();
    expect(screen.getByText('Members (3)')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Second Member was added to the project.',
    );

    await user.click(screen.getByRole('button', { name: 'Remove Demo Member' }));

    await waitFor(() =>
      expect(removeProjectMember).toHaveBeenCalledWith(PROJECT_ID, member.id),
    );
    await waitFor(() => expect(screen.queryByText('Demo Member')).not.toBeInTheDocument());
    expect(screen.getByText('Members (2)')).toBeInTheDocument();
  });

  it('shows member validation and backend errors', async () => {
    const user = userEvent.setup();
    getProject.mockResolvedValue(
      makeDetails(makeProject(), [makeMembership(manager), makeMembership(member)]),
    );
    addProjectMember.mockRejectedValue(
      new ApiError('This user is already a project member.', { status: 409 }),
    );

    renderApp(manager, [`/projects/${PROJECT_ID}`]);
    await screen.findByRole('heading', { name: 'Apollo Launch' });

    await user.type(screen.getByLabelText('User ID'), 'not-a-user-id');
    await user.click(screen.getByRole('button', { name: 'Add member' }));
    expect(screen.getByText('Enter a valid user ID')).toBeInTheDocument();
    expect(addProjectMember).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('User ID'));
    await user.type(screen.getByLabelText('User ID'), secondMember.id);
    await user.click(screen.getByRole('button', { name: 'Add member' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This user is already a project member.',
    );
    expect(addProjectMember).toHaveBeenCalledTimes(1);
  });

  it('lets an admin add a member from the active user list', async () => {
    const user = userEvent.setup();
    const project = makeProject({ managerId: admin.id, manager: admin });
    getProject.mockResolvedValue(makeDetails(project, [makeMembership(admin)]));
    listUsers.mockResolvedValue({
      users: [admin, manager, member],
      pagination: { page: 1, limit: 100, total: 3, totalPages: 1 },
    });
    addProjectMember.mockResolvedValue(makeMembership(manager));

    renderApp(admin, [`/projects/${PROJECT_ID}`]);

    expect(await screen.findByRole('heading', { name: 'Apollo Launch' })).toBeInTheDocument();
    await screen.findByRole('option', { name: 'Manager User (manager@example.com)' });

    expect(
      screen.queryByRole('option', { name: 'Admin User (admin@example.com)' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add member' })).toBeDisabled();

    await user.selectOptions(screen.getByLabelText('User'), manager.id);
    expect(screen.getByRole('button', { name: 'Add member' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Add member' }));

    await waitFor(() => expect(addProjectMember).toHaveBeenCalledWith(PROJECT_ID, manager.id));
    expect(await screen.findByText('Manager User')).toBeInTheDocument();
  });

  it('shows a not-found message when the project is missing or hidden', async () => {
    getProject.mockRejectedValue(new ApiError('Project not found.', { status: 404 }));

    renderApp(member, [`/projects/${PROJECT_ID}`]);

    expect(await screen.findByRole('alert')).toHaveTextContent('Project not found.');
    expect(screen.getByRole('link', { name: 'Back to projects' })).toBeInTheDocument();
  });

  it('shows the backend conflict message when deleting a project with tasks fails', async () => {
    const user = userEvent.setup();
    getProject.mockResolvedValue(makeDetails(makeProject(), [makeMembership(manager)]));
    deleteProject.mockRejectedValue(
      new ApiError('Cannot delete a project that still has tasks. Delete or move the tasks first.', {
        status: 409,
      }),
    );

    renderApp(admin, [`/projects/${PROJECT_ID}`]);
    await screen.findByRole('heading', { name: 'Apollo Launch' });

    await user.click(screen.getByRole('button', { name: 'Delete project' }));
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText('Delete "Apollo Launch"? This cannot be undone.'),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Delete project' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Cannot delete a project that still has tasks. Delete or move the tasks first.',
    );
    expect(deleteProject).toHaveBeenCalledWith(PROJECT_ID);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('deletes a project and returns to the updated list', async () => {
    const user = userEvent.setup();
    getProject.mockResolvedValue(makeDetails(makeProject(), [makeMembership(manager)]));
    deleteProject.mockResolvedValue({ id: PROJECT_ID });
    listProjects.mockResolvedValue({
      projects: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
    });

    renderApp(admin, [`/projects/${PROJECT_ID}`]);
    await screen.findByRole('heading', { name: 'Apollo Launch' });

    await user.click(screen.getByRole('button', { name: 'Delete project' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete project' }));

    await waitFor(() => expect(deleteProject).toHaveBeenCalledWith(PROJECT_ID));
    expect(await screen.findByRole('heading', { name: 'Projects' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'No projects found' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Project "Apollo Launch" was deleted.',
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
