import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

// Database-independent tests: Prisma is replaced with mocks.
vi.mock('../src/config/prisma.js', () => {
  const prismaMock = {
    user: { findUnique: vi.fn() },
    project: { findUnique: vi.fn() },
    projectMember: { findUnique: vi.fn() },
    task: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  };
  return { prisma: prismaMock };
});

import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';

const ADMIN_ID = '22222222-2222-4222-8222-222222222222';
const MANAGER_ID = '44444444-4444-4444-8444-444444444444';
const OTHER_MANAGER_ID = '55555555-5555-4555-8555-555555555555';
const MEMBER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_MEMBER_ID = '66666666-6666-4666-8666-666666666666';
const PROJECT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_PROJECT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TASK_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const TIMESTAMP = new Date('2026-12-20T10:00:00.000Z');
const DUE_DATE = new Date('2026-12-30T00:00:00.000Z');
const HASH = '$2b$04$abcdefghijklmnopqrstuuJ8mJ8mJ8mJ8mJ8mJ8mJ8mJ8mJ8mJ8mJ8m';

function makeUser(overrides = {}) {
  return {
    id: MEMBER_ID,
    name: 'Demo Member',
    email: 'member@example.com',
    passwordHash: HASH,
    role: 'TEAM_MEMBER',
    isActive: true,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    ...overrides,
  };
}

const adminUser = () =>
  makeUser({ id: ADMIN_ID, name: 'Admin User', email: 'admin@example.com', role: 'ADMIN' });
const managerUser = () =>
  makeUser({ id: MANAGER_ID, name: 'Manager User', email: 'manager@example.com', role: 'MANAGER' });
const otherManagerUser = () =>
  makeUser({
    id: OTHER_MANAGER_ID,
    name: 'Other Manager',
    email: 'other.manager@example.com',
    role: 'MANAGER',
  });
const memberUser = () => makeUser();
const otherMemberUser = () =>
  makeUser({ id: OTHER_MEMBER_ID, name: 'Other Member', email: 'other.member@example.com' });

function makeProject(overrides = {}) {
  return {
    id: PROJECT_ID,
    name: 'Apollo Launch',
    description: 'First project',
    status: 'ACTIVE',
    startDate: new Date('2026-12-01T00:00:00.000Z'),
    endDate: new Date('2027-01-15T00:00:00.000Z'),
    managerId: MANAGER_ID,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    members: [],
    ...overrides,
  };
}

function makeTask(overrides = {}) {
  return {
    id: TASK_ID,
    title: 'Build login page',
    description: 'Create the login form',
    status: 'TODO',
    priority: 'MEDIUM',
    dueDate: DUE_DATE,
    projectId: PROJECT_ID,
    assigneeId: MEMBER_ID,
    createdById: MANAGER_ID,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    ...overrides,
  };
}

function taskWithRelations(overrides = {}) {
  return {
    ...makeTask(),
    project: makeProject(),
    assignee: memberUser(),
    createdBy: managerUser(),
    ...overrides,
  };
}

function tokenFor(user) {
  return jwt.sign({ sub: user.id, role: user.role }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '15m',
    issuer: 'task-team-api',
    audience: 'task-team-client',
  });
}

function authHeader(user) {
  return `Bearer ${tokenFor(user)}`;
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('POST /api/projects/:projectId/tasks', () => {
  it('lets an admin create a task with an active project member as assignee', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(adminUser())
      .mockResolvedValueOnce(memberUser());
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));
    prisma.projectMember.findUnique.mockResolvedValue({ id: 'pm-1' });
    prisma.task.create.mockResolvedValue(
      taskWithRelations({ createdById: ADMIN_ID, assignee: memberUser(), createdBy: adminUser() }),
    );

    const response = await request(app)
      .post(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(adminUser()))
      .send({ title: '  Build login page  ', assignedToId: MEMBER_ID });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe('Task created successfully.');
    expect(response.body.data.task).toMatchObject({
      id: TASK_ID,
      title: 'Build login page',
      status: 'TODO',
      priority: 'MEDIUM',
      projectId: PROJECT_ID,
      assignedToId: MEMBER_ID,
      createdById: ADMIN_ID,
    });
    expect(response.body.data.task.assignee).toEqual({
      id: MEMBER_ID,
      name: 'Demo Member',
      email: 'member@example.com',
      role: 'TEAM_MEMBER',
      isActive: true,
      createdAt: TIMESTAMP.toISOString(),
      updatedAt: TIMESTAMP.toISOString(),
    });
    expect(JSON.stringify(response.body)).not.toContain(HASH);

    expect(prisma.task.create).toHaveBeenCalledWith({
      data: {
        title: 'Build login page',
        description: null,
        status: 'TODO',
        priority: 'MEDIUM',
        dueDate: null,
        projectId: PROJECT_ID,
        assigneeId: MEMBER_ID,
        createdById: ADMIN_ID,
      },
      include: expect.any(Object),
    });
  });

  it('lets a project manager create a task without an assignee', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValue(
      makeProject({ managerId: MANAGER_ID, members: [] }),
    );
    prisma.task.create.mockResolvedValue(
      taskWithRelations({
        title: 'Write tests',
        description: 'Add tests',
        priority: 'HIGH',
        dueDate: new Date('2027-01-05T00:00:00.000Z'),
        assigneeId: null,
        createdById: MANAGER_ID,
        assignee: null,
      }),
    );

    const response = await request(app)
      .post(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(managerUser()))
      .send({
        title: '  Write tests  ',
        description: '  Add tests  ',
        priority: 'HIGH',
        dueDate: '2027-01-05',
      });

    expect(response.status).toBe(201);
    expect(response.body.data.task.assignedToId).toBeNull();
    expect(response.body.data.task.assignee).toBeNull();

    expect(prisma.task.create).toHaveBeenCalledWith({
      data: {
        title: 'Write tests',
        description: 'Add tests',
        status: 'TODO',
        priority: 'HIGH',
        dueDate: new Date('2027-01-05T00:00:00.000Z'),
        projectId: PROJECT_ID,
        assigneeId: null,
        createdById: MANAGER_ID,
      },
      include: expect.any(Object),
    });
    expect(prisma.projectMember.findUnique).not.toHaveBeenCalled();
  });

  it('forbids a team member from creating a task', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(memberUser());

    const response = await request(app)
      .post(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(memberUser()))
      .send({ title: 'Build login page' });

    expect(response.status).toBe(403);
    expect(response.body.success).toBe(false);
    expect(prisma.task.create).not.toHaveBeenCalled();
    expect(prisma.project.findUnique).not.toHaveBeenCalled();
  });

  it('rejects an invalid project UUID', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());

    const response = await request(app)
      .post('/api/projects/not-a-uuid/tasks')
      .set('Authorization', authHeader(adminUser()))
      .send({ title: 'Build login page' });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe('Validation failed');
    expect(response.body.errors).toContainEqual(
      expect.objectContaining({ path: 'projectId' }),
    );
    expect(prisma.task.create).not.toHaveBeenCalled();
  });

  it('rejects invalid task input and unknown fields', async () => {
    prisma.user.findUnique.mockResolvedValue(adminUser());

    const emptyTitle = await request(app)
      .post(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(adminUser()))
      .send({ title: '   ' });
    expect(emptyTitle.status).toBe(400);
    expect(emptyTitle.body.errors).toContainEqual(
      expect.objectContaining({ path: 'title' }),
    );

    const unknownField = await request(app)
      .post(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(adminUser()))
      .send({ title: 'Build login page', createdById: ADMIN_ID });
    expect(unknownField.status).toBe(400);

    const invalidStatus = await request(app)
      .post(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(adminUser()))
      .send({ title: 'Build login page', status: 'DONE' });
    expect(invalidStatus.status).toBe(400);

    const invalidPriority = await request(app)
      .post(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(adminUser()))
      .send({ title: 'Build login page', priority: 'CRITICAL' });
    expect(invalidPriority.status).toBe(400);

    const invalidDate = await request(app)
      .post(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(adminUser()))
      .send({ title: 'Build login page', dueDate: '2026-02-30' });
    expect(invalidDate.status).toBe(400);

    const invalidAssignee = await request(app)
      .post(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(adminUser()))
      .send({ title: 'Build login page', assignedToId: 'not-a-uuid' });
    expect(invalidAssignee.status).toBe(400);

    expect(prisma.task.create).not.toHaveBeenCalled();
    expect(prisma.project.findUnique).not.toHaveBeenCalled();
  });

  it('returns 404 when the assignee does not exist', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(adminUser())
      .mockResolvedValueOnce(null);
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));

    const response = await request(app)
      .post(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(adminUser()))
      .send({ title: 'Build login page', assignedToId: OTHER_MEMBER_ID });

    expect(response.status).toBe(404);
    expect(response.body.message).toBe('User not found.');
    expect(prisma.task.create).not.toHaveBeenCalled();
  });

  it('rejects an inactive assignee', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(adminUser())
      .mockResolvedValueOnce({ ...otherMemberUser(), isActive: false });
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));

    const response = await request(app)
      .post(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(adminUser()))
      .send({ title: 'Build login page', assignedToId: OTHER_MEMBER_ID });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe('Validation failed');
    expect(response.body.errors).toContainEqual(
      expect.objectContaining({
        path: 'assignedToId',
        message: 'Selected user is not active',
      }),
    );
    expect(prisma.task.create).not.toHaveBeenCalled();
  });

  it('rejects an assignee who is not a project member', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(adminUser())
      .mockResolvedValueOnce(otherMemberUser());
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));
    prisma.projectMember.findUnique.mockResolvedValue(null);

    const response = await request(app)
      .post(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(adminUser()))
      .send({ title: 'Build login page', assignedToId: OTHER_MEMBER_ID });

    expect(response.status).toBe(400);
    expect(response.body.errors).toContainEqual(
      expect.objectContaining({
        path: 'assignedToId',
        message: 'Selected user is not a project member',
      }),
    );
    expect(prisma.task.create).not.toHaveBeenCalled();
  });

  it('returns 404 when the project does not exist', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValue(null);

    const response = await request(app)
      .post(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(adminUser()))
      .send({ title: 'Build login page' });

    expect(response.status).toBe(404);
    expect(response.body.message).toBe('Project not found.');
    expect(prisma.task.create).not.toHaveBeenCalled();
  });

  it('forbids a manager who does not manage the project', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValue(
      makeProject({ managerId: OTHER_MANAGER_ID, members: [] }),
    );

    const response = await request(app)
      .post(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(managerUser()))
      .send({ title: 'Build login page' });

    expect(response.status).toBe(403);
    expect(prisma.task.create).not.toHaveBeenCalled();
  });
});

describe('GET /api/projects/:projectId/tasks', () => {
  it('lets an admin list tasks in any project', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));
    prisma.task.findMany.mockResolvedValue([
      { ...makeTask(), assignee: memberUser(), createdBy: managerUser() },
    ]);
    prisma.task.count.mockResolvedValue(1);

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    expect(response.body.message).toBe('Tasks retrieved successfully.');
    expect(response.body.data.tasks).toHaveLength(1);
    expect(response.body.data.tasks[0]).toMatchObject({
      id: TASK_ID,
      title: 'Build login page',
      assignedToId: MEMBER_ID,
      projectId: PROJECT_ID,
    });
    expect(response.body.data.tasks[0].assignee.email).toBe('member@example.com');
    expect(JSON.stringify(response.body)).not.toContain(HASH);
    expect(response.body.data.pagination).toEqual({
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1,
    });

    expect(prisma.task.findMany).toHaveBeenCalledWith({
      where: { projectId: PROJECT_ID },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: 0,
      take: 20,
      include: expect.any(Object),
    });
    expect(prisma.task.count).toHaveBeenCalledWith({
      where: { projectId: PROJECT_ID },
    });
  });

  it('lets a manager list tasks in a project they manage', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValue(
      makeProject({ managerId: MANAGER_ID, members: [] }),
    );
    prisma.task.findMany.mockResolvedValue([]);
    prisma.task.count.mockResolvedValue(0);

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(200);
    expect(response.body.data.tasks).toEqual([]);
  });

  it('lets a manager list tasks in a project they belong to', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValue(
      makeProject({
        managerId: OTHER_MANAGER_ID,
        members: [{ id: 'pm-1', userId: MANAGER_ID }],
      }),
    );
    prisma.task.findMany.mockResolvedValue([]);
    prisma.task.count.mockResolvedValue(0);

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(200);
  });

  it('lets a team member list tasks in a project they belong to', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(memberUser());
    prisma.project.findUnique.mockResolvedValue(
      makeProject({
        managerId: MANAGER_ID,
        members: [{ id: 'pm-1', userId: MEMBER_ID }],
      }),
    );
    prisma.task.findMany.mockResolvedValue([]);
    prisma.task.count.mockResolvedValue(0);

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(memberUser()));

    expect(response.status).toBe(200);
  });

  it('returns 404 for a team member who is not a project member', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(memberUser());
    prisma.project.findUnique.mockResolvedValue(
      makeProject({ managerId: MANAGER_ID, members: [] }),
    );

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(memberUser()));

    expect(response.status).toBe(404);
    expect(response.body.message).toBe('Project not found.');
    expect(prisma.task.findMany).not.toHaveBeenCalled();
  });

  it('returns 404 for an unrelated manager', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValue(
      makeProject({ managerId: OTHER_MANAGER_ID, members: [] }),
    );

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}/tasks`)
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(404);
    expect(prisma.task.findMany).not.toHaveBeenCalled();
  });

  it('paginates results', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));
    prisma.task.findMany.mockResolvedValue([]);
    prisma.task.count.mockResolvedValue(25);

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}/tasks?page=2&limit=5`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    expect(response.body.data.pagination).toEqual({
      page: 2,
      limit: 5,
      total: 25,
      totalPages: 5,
    });
    expect(prisma.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 5, take: 5 }),
    );
  });

  it('searches task titles in the database query', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));
    prisma.task.findMany.mockResolvedValue([]);
    prisma.task.count.mockResolvedValue(0);

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}/tasks?search=login`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    const expectedWhere = {
      AND: [
        { projectId: PROJECT_ID },
        { title: { contains: 'login', mode: 'insensitive' } },
      ],
    };
    expect(prisma.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expectedWhere }),
    );
    expect(prisma.task.count).toHaveBeenCalledWith({ where: expectedWhere });
  });

  it('filters by status', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));
    prisma.task.findMany.mockResolvedValue([]);
    prisma.task.count.mockResolvedValue(0);

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}/tasks?status=IN_PROGRESS`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    expect(prisma.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { AND: [{ projectId: PROJECT_ID }, { status: 'IN_PROGRESS' }] },
      }),
    );
  });

  it('filters by priority', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));
    prisma.task.findMany.mockResolvedValue([]);
    prisma.task.count.mockResolvedValue(0);

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}/tasks?priority=URGENT`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    expect(prisma.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { AND: [{ projectId: PROJECT_ID }, { priority: 'URGENT' }] },
      }),
    );
  });

  it('filters by assignee using assignedToId', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));
    prisma.task.findMany.mockResolvedValue([]);
    prisma.task.count.mockResolvedValue(0);

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}/tasks?assignedToId=${MEMBER_ID}`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    expect(prisma.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { AND: [{ projectId: PROJECT_ID }, { assigneeId: MEMBER_ID }] },
      }),
    );
  });

  it('sorts results and keeps a stable second sort on id', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));
    prisma.task.findMany.mockResolvedValue([]);
    prisma.task.count.mockResolvedValue(0);

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}/tasks?sortBy=dueDate&sortOrder=asc`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    expect(prisma.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
      }),
    );
  });

  it('rejects invalid params and query parameters', async () => {
    prisma.user.findUnique.mockResolvedValue(adminUser());

    const invalidUrls = [
      '/api/projects/not-a-uuid/tasks',
      `/api/projects/${PROJECT_ID}/tasks?page=0`,
      `/api/projects/${PROJECT_ID}/tasks?limit=101`,
      `/api/projects/${PROJECT_ID}/tasks?status=DONE`,
      `/api/projects/${PROJECT_ID}/tasks?priority=CRITICAL`,
      `/api/projects/${PROJECT_ID}/tasks?assignedToId=not-a-uuid`,
      `/api/projects/${PROJECT_ID}/tasks?sortBy=description`,
      `/api/projects/${PROJECT_ID}/tasks?sortOrder=up`,
      `/api/projects/${PROJECT_ID}/tasks?unknown=value`,
    ];

    for (const url of invalidUrls) {
      const response = await request(app)
        .get(url)
        .set('Authorization', authHeader(adminUser()));
      expect(response.status, url).toBe(400);
    }

    expect(prisma.task.findMany).not.toHaveBeenCalled();
  });
});

describe('GET /api/tasks/:id', () => {
  it('lets an admin view any task with safe related users', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.task.findUnique.mockResolvedValue(taskWithRelations());
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));

    const response = await request(app)
      .get(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    expect(response.body.message).toBe('Task retrieved successfully.');
    const { task } = response.body.data;
    expect(task).toMatchObject({
      id: TASK_ID,
      title: 'Build login page',
      assignedToId: MEMBER_ID,
      projectId: PROJECT_ID,
    });
    expect(task.project).toEqual({
      id: PROJECT_ID,
      name: 'Apollo Launch',
      status: 'ACTIVE',
      managerId: MANAGER_ID,
    });
    expect(task.assignee.email).toBe('member@example.com');
    expect(task.createdBy.email).toBe('manager@example.com');
    expect(JSON.stringify(response.body)).not.toContain(HASH);
    expect(prisma.task.findUnique).toHaveBeenCalledWith({
      where: { id: TASK_ID },
      include: expect.any(Object),
    });
  });

  it('lets a project member view a task', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(memberUser());
    prisma.task.findUnique.mockResolvedValue(taskWithRelations());
    prisma.project.findUnique.mockResolvedValue(
      makeProject({
        managerId: MANAGER_ID,
        members: [{ id: 'pm-1', userId: MEMBER_ID }],
      }),
    );

    const response = await request(app)
      .get(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(memberUser()));

    expect(response.status).toBe(200);
  });

  it('lets a manager who is a project member view a task', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.task.findUnique.mockResolvedValue(taskWithRelations());
    prisma.project.findUnique.mockResolvedValue(
      makeProject({
        managerId: OTHER_MANAGER_ID,
        members: [{ id: 'pm-1', userId: MANAGER_ID }],
      }),
    );

    const response = await request(app)
      .get(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(200);
  });

  it('returns 404 for a task in a project the user cannot view', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(memberUser());
    prisma.task.findUnique.mockResolvedValue(taskWithRelations());
    prisma.project.findUnique.mockResolvedValue(
      makeProject({ managerId: MANAGER_ID, members: [] }),
    );

    const response = await request(app)
      .get(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(memberUser()));

    expect(response.status).toBe(404);
    expect(response.body.message).toBe('Task not found.');
  });

  it('returns 404 when the task does not exist', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.task.findUnique.mockResolvedValue(null);

    const response = await request(app)
      .get(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(404);
    expect(response.body.message).toBe('Task not found.');
    expect(prisma.project.findUnique).not.toHaveBeenCalled();
  });

  it('rejects an invalid task UUID', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());

    const response = await request(app)
      .get('/api/tasks/not-a-uuid')
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(400);
    expect(response.body.errors).toContainEqual(
      expect.objectContaining({ path: 'id' }),
    );
    expect(prisma.task.findUnique).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/tasks/:id', () => {
  it('lets an admin update any task field', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.task.findUnique.mockResolvedValue(makeTask());
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));
    prisma.task.update.mockResolvedValue(
      taskWithRelations({
        title: 'Updated title',
        priority: 'HIGH',
        status: 'IN_PROGRESS',
        assignee: memberUser(),
        createdBy: managerUser(),
      }),
    );

    const response = await request(app)
      .patch(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(adminUser()))
      .send({ title: 'Updated title', priority: 'HIGH', status: 'IN_PROGRESS' });

    expect(response.status).toBe(200);
    expect(response.body.message).toBe('Task updated successfully.');
    expect(response.body.data.task).toMatchObject({
      title: 'Updated title',
      priority: 'HIGH',
      status: 'IN_PROGRESS',
    });
    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: TASK_ID },
      data: { title: 'Updated title', priority: 'HIGH', status: 'IN_PROGRESS' },
      include: expect.any(Object),
    });
  });

  it('lets a manager update a task in a project they manage', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.task.findUnique.mockResolvedValue(makeTask());
    prisma.project.findUnique.mockResolvedValue(
      makeProject({ managerId: MANAGER_ID, members: [] }),
    );
    prisma.task.update.mockResolvedValue(
      taskWithRelations({ dueDate: new Date('2027-01-10T00:00:00.000Z') }),
    );

    const response = await request(app)
      .patch(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(managerUser()))
      .send({ dueDate: '2027-01-10' });

    expect(response.status).toBe(200);
    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: TASK_ID },
      data: { dueDate: new Date('2027-01-10T00:00:00.000Z') },
      include: expect.any(Object),
    });
  });

  it('lets an assigned team member update the task status', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(memberUser());
    prisma.task.findUnique.mockResolvedValue(makeTask({ assigneeId: MEMBER_ID }));
    prisma.project.findUnique.mockResolvedValue(
      makeProject({
        managerId: MANAGER_ID,
        members: [{ id: 'pm-1', userId: MEMBER_ID }],
      }),
    );
    prisma.task.update.mockResolvedValue(taskWithRelations({ status: 'COMPLETED' }));

    const response = await request(app)
      .patch(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(memberUser()))
      .send({ status: 'COMPLETED' });

    expect(response.status).toBe(200);
    expect(response.body.data.task.status).toBe('COMPLETED');
    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: TASK_ID },
      data: { status: 'COMPLETED' },
      include: expect.any(Object),
    });
  });

  it('forbids an assigned team member from changing other fields', async () => {
    prisma.user.findUnique.mockResolvedValue(memberUser());
    prisma.task.findUnique.mockResolvedValue(makeTask({ assigneeId: MEMBER_ID }));
    prisma.project.findUnique.mockResolvedValue(
      makeProject({
        managerId: MANAGER_ID,
        members: [{ id: 'pm-1', userId: MEMBER_ID }],
      }),
    );

    const body = await request(app)
      .patch(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(memberUser()))
      .send({ status: 'IN_PROGRESS', title: 'Changed by member' });
    expect(body.status).toBe(403);
    expect(body.body.message).toBe(
      'Team members can only update the status of a task assigned to them.',
    );

    const priority = await request(app)
      .patch(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(memberUser()))
      .send({ priority: 'URGENT' });
    expect(priority.status).toBe(403);

    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it('forbids a team member who is not assigned to the task', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(memberUser());
    prisma.task.findUnique.mockResolvedValue(makeTask({ assigneeId: OTHER_MEMBER_ID }));

    const response = await request(app)
      .patch(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(memberUser()))
      .send({ status: 'COMPLETED' });

    expect(response.status).toBe(403);
    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it('denies a manager who does not manage the task project', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.task.findUnique.mockResolvedValue(makeTask());
    prisma.project.findUnique.mockResolvedValue(
      makeProject({ managerId: OTHER_MANAGER_ID, members: [] }),
    );

    const response = await request(app)
      .patch(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(managerUser()))
      .send({ status: 'COMPLETED' });

    expect(response.status).toBe(403);
    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it('rejects invalid status, priority and due date', async () => {
    prisma.user.findUnique.mockResolvedValue(adminUser());

    const invalidBodies = [
      { status: 'DONE' },
      { priority: 'CRITICAL' },
      { dueDate: '2026-02-30' },
      { dueDate: 'not-a-date' },
      { assignedToId: 'not-a-uuid' },
      { unknownField: true },
      {},
    ];

    for (const body of invalidBodies) {
      const response = await request(app)
        .patch(`/api/tasks/${TASK_ID}`)
        .set('Authorization', authHeader(adminUser()))
        .send(body);
      expect(response.status, JSON.stringify(body)).toBe(400);
    }

    expect(prisma.task.findUnique).not.toHaveBeenCalled();
    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it('returns 404 when a new assignee does not exist', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(adminUser())
      .mockResolvedValueOnce(null);
    prisma.task.findUnique.mockResolvedValue(makeTask());
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));

    const response = await request(app)
      .patch(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(adminUser()))
      .send({ assignedToId: OTHER_MEMBER_ID });

    expect(response.status).toBe(404);
    expect(response.body.message).toBe('User not found.');
    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it('rejects an inactive new assignee', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(adminUser())
      .mockResolvedValueOnce({ ...otherMemberUser(), isActive: false });
    prisma.task.findUnique.mockResolvedValue(makeTask());
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));

    const response = await request(app)
      .patch(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(adminUser()))
      .send({ assignedToId: OTHER_MEMBER_ID });

    expect(response.status).toBe(400);
    expect(response.body.errors).toContainEqual(
      expect.objectContaining({
        path: 'assignedToId',
        message: 'Selected user is not active',
      }),
    );
    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it('rejects a new assignee who is not a member of the task project', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(adminUser())
      .mockResolvedValueOnce(otherMemberUser());
    prisma.task.findUnique.mockResolvedValue(makeTask());
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));
    prisma.projectMember.findUnique.mockResolvedValue(null);

    const response = await request(app)
      .patch(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(adminUser()))
      .send({ assignedToId: OTHER_MEMBER_ID });

    expect(response.status).toBe(400);
    expect(response.body.errors).toContainEqual(
      expect.objectContaining({
        path: 'assignedToId',
        message: 'Selected user is not a project member',
      }),
    );
    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it('prevents a manager from moving a task to an unauthorized project', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.task.findUnique.mockResolvedValue(makeTask());
    prisma.project.findUnique
      .mockResolvedValueOnce(makeProject({ managerId: MANAGER_ID, members: [] }))
      .mockResolvedValueOnce(
        makeProject({ id: OTHER_PROJECT_ID, managerId: OTHER_MANAGER_ID, members: [] }),
      );

    const response = await request(app)
      .patch(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(managerUser()))
      .send({ projectId: OTHER_PROJECT_ID });

    expect(response.status).toBe(403);
    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it('lets an admin move a task to another project and clear the assignee', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.task.findUnique.mockResolvedValue(makeTask());
    prisma.project.findUnique
      .mockResolvedValueOnce(makeProject({ members: [] }))
      .mockResolvedValueOnce(
        makeProject({ id: OTHER_PROJECT_ID, name: 'Other Project', members: [] }),
      );
    prisma.task.update.mockResolvedValue(
      taskWithRelations({
        projectId: OTHER_PROJECT_ID,
        assigneeId: null,
        assignee: null,
      }),
    );

    const response = await request(app)
      .patch(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(adminUser()))
      .send({ projectId: OTHER_PROJECT_ID, assignedToId: null });

    expect(response.status).toBe(200);
    expect(response.body.data.task.projectId).toBe(OTHER_PROJECT_ID);
    expect(response.body.data.task.assignedToId).toBeNull();
    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: TASK_ID },
      data: { projectId: OTHER_PROJECT_ID, assigneeId: null },
      include: expect.any(Object),
    });
  });
});

describe('DELETE /api/tasks/:id', () => {
  it('lets an admin delete any task', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.task.findUnique.mockResolvedValue(makeTask());
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));
    prisma.task.delete.mockResolvedValue(makeTask());

    const response = await request(app)
      .delete(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    expect(response.body.message).toBe('Task deleted successfully.');
    expect(response.body.data).toEqual({ id: TASK_ID });
    expect(prisma.task.delete).toHaveBeenCalledWith({ where: { id: TASK_ID } });
  });

  it('lets a manager delete a task in a project they manage', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.task.findUnique.mockResolvedValue(makeTask());
    prisma.project.findUnique.mockResolvedValue(
      makeProject({ managerId: MANAGER_ID, members: [] }),
    );
    prisma.task.delete.mockResolvedValue(makeTask());

    const response = await request(app)
      .delete(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(200);
    expect(prisma.task.delete).toHaveBeenCalledTimes(1);
  });

  it('forbids a team member from deleting a task', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(memberUser());

    const response = await request(app)
      .delete(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(memberUser()));

    expect(response.status).toBe(403);
    expect(prisma.task.delete).not.toHaveBeenCalled();
  });

  it('denies a manager who does not manage the task project', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.task.findUnique.mockResolvedValue(makeTask());
    prisma.project.findUnique.mockResolvedValue(
      makeProject({ managerId: OTHER_MANAGER_ID, members: [] }),
    );

    const response = await request(app)
      .delete(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(403);
    expect(prisma.task.delete).not.toHaveBeenCalled();
  });

  it('returns 404 when the task does not exist', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.task.findUnique.mockResolvedValue(null);

    const response = await request(app)
      .delete(`/api/tasks/${TASK_ID}`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(404);
    expect(response.body.message).toBe('Task not found.');
    expect(prisma.task.delete).not.toHaveBeenCalled();
  });

  it('rejects an invalid task UUID', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());

    const response = await request(app)
      .delete('/api/tasks/not-a-uuid')
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(400);
    expect(prisma.task.delete).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/tasks/:id/assignee', () => {
  const url = `/api/tasks/${TASK_ID}/assignee`;

  it('lets an admin assign a task to an active project member', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(adminUser())
      .mockResolvedValueOnce(memberUser());
    prisma.task.findUnique.mockResolvedValue(makeTask({ assigneeId: null }));
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));
    prisma.projectMember.findUnique.mockResolvedValue({ id: 'pm-1' });
    prisma.task.update.mockResolvedValue(taskWithRelations({ assignee: memberUser() }));

    const response = await request(app)
      .patch(url)
      .set('Authorization', authHeader(adminUser()))
      .send({ assignedToId: MEMBER_ID });

    expect(response.status).toBe(200);
    expect(response.body.message).toBe('Task assignee updated successfully.');
    expect(response.body.data.task.assignedToId).toBe(MEMBER_ID);
    expect(response.body.data.task.assignee.email).toBe('member@example.com');
    expect(JSON.stringify(response.body)).not.toContain(HASH);
    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: TASK_ID },
      data: { assigneeId: MEMBER_ID },
      include: expect.any(Object),
    });
  });

  it('lets a project manager reassign a task', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(managerUser())
      .mockResolvedValueOnce(otherMemberUser());
    prisma.task.findUnique.mockResolvedValue(makeTask({ assigneeId: MEMBER_ID }));
    prisma.project.findUnique.mockResolvedValue(
      makeProject({ managerId: MANAGER_ID, members: [] }),
    );
    prisma.projectMember.findUnique.mockResolvedValue({ id: 'pm-2' });
    prisma.task.update.mockResolvedValue(
      taskWithRelations({ assigneeId: OTHER_MEMBER_ID, assignee: otherMemberUser() }),
    );

    const response = await request(app)
      .patch(url)
      .set('Authorization', authHeader(managerUser()))
      .send({ assignedToId: OTHER_MEMBER_ID });

    expect(response.status).toBe(200);
    expect(response.body.data.task.assignedToId).toBe(OTHER_MEMBER_ID);
    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: TASK_ID },
      data: { assigneeId: OTHER_MEMBER_ID },
      include: expect.any(Object),
    });
  });

  it('lets an admin unassign a task with null', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.task.findUnique.mockResolvedValue(makeTask({ assigneeId: MEMBER_ID }));
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));
    prisma.task.update.mockResolvedValue(
      taskWithRelations({ assigneeId: null, assignee: null }),
    );

    const response = await request(app)
      .patch(url)
      .set('Authorization', authHeader(adminUser()))
      .send({ assignedToId: null });

    expect(response.status).toBe(200);
    expect(response.body.data.task.assignedToId).toBeNull();
    expect(response.body.data.task.assignee).toBeNull();
    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: TASK_ID },
      data: { assigneeId: null },
      include: expect.any(Object),
    });
    expect(prisma.projectMember.findUnique).not.toHaveBeenCalled();
  });

  it('rejects an inactive user', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(adminUser())
      .mockResolvedValueOnce({ ...otherMemberUser(), isActive: false });
    prisma.task.findUnique.mockResolvedValue(makeTask());
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));

    const response = await request(app)
      .patch(url)
      .set('Authorization', authHeader(adminUser()))
      .send({ assignedToId: OTHER_MEMBER_ID });

    expect(response.status).toBe(400);
    expect(response.body.errors).toContainEqual(
      expect.objectContaining({
        path: 'assignedToId',
        message: 'Selected user is not active',
      }),
    );
    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it('rejects a user who is not a project member', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(adminUser())
      .mockResolvedValueOnce(otherMemberUser());
    prisma.task.findUnique.mockResolvedValue(makeTask());
    prisma.project.findUnique.mockResolvedValue(makeProject({ members: [] }));
    prisma.projectMember.findUnique.mockResolvedValue(null);

    const response = await request(app)
      .patch(url)
      .set('Authorization', authHeader(adminUser()))
      .send({ assignedToId: OTHER_MEMBER_ID });

    expect(response.status).toBe(400);
    expect(response.body.errors).toContainEqual(
      expect.objectContaining({
        path: 'assignedToId',
        message: 'Selected user is not a project member',
      }),
    );
    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it('forbids a team member from assigning tasks', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(memberUser());

    const response = await request(app)
      .patch(url)
      .set('Authorization', authHeader(memberUser()))
      .send({ assignedToId: MEMBER_ID });

    expect(response.status).toBe(403);
    expect(prisma.task.findUnique).not.toHaveBeenCalled();
    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it('denies a manager who does not manage the task project', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.task.findUnique.mockResolvedValue(makeTask());
    prisma.project.findUnique.mockResolvedValue(
      makeProject({ managerId: OTHER_MANAGER_ID, members: [] }),
    );

    const response = await request(app)
      .patch(url)
      .set('Authorization', authHeader(managerUser()))
      .send({ assignedToId: MEMBER_ID });

    expect(response.status).toBe(403);
    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it('returns 404 when the task does not exist', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.task.findUnique.mockResolvedValue(null);

    const response = await request(app)
      .patch(url)
      .set('Authorization', authHeader(adminUser()))
      .send({ assignedToId: MEMBER_ID });

    expect(response.status).toBe(404);
    expect(response.body.message).toBe('Task not found.');
    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it('rejects invalid or missing assignedToId', async () => {
    prisma.user.findUnique.mockResolvedValue(adminUser());

    const invalidId = await request(app)
      .patch(url)
      .set('Authorization', authHeader(adminUser()))
      .send({ assignedToId: 'not-a-uuid' });
    expect(invalidId.status).toBe(400);

    const missingId = await request(app)
      .patch(url)
      .set('Authorization', authHeader(adminUser()))
      .send({});
    expect(missingId.status).toBe(400);

    const unknownField = await request(app)
      .patch(url)
      .set('Authorization', authHeader(adminUser()))
      .send({ assignedToId: MEMBER_ID, role: 'ADMIN' });
    expect(unknownField.status).toBe(400);

    expect(prisma.task.update).not.toHaveBeenCalled();
  });
});
