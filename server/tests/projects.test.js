import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

// Database-independent tests: Prisma is replaced with mocks.
vi.mock('../src/config/prisma.js', () => {
  const prismaMock = {
    user: { findUnique: vi.fn() },
    project: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    projectMember: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
      upsert: vi.fn(),
    },
    task: { count: vi.fn(), groupBy: vi.fn() },
    $transaction: vi.fn(),
  };
  return { prisma: prismaMock };
});

import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { SAFE_USER_SELECT } from '../src/utils/serializers.js';

const ADMIN_ID = '22222222-2222-4222-8222-222222222222';
const MANAGER_ID = '44444444-4444-4444-8444-444444444444';
const OTHER_MANAGER_ID = '55555555-5555-4555-8555-555555555555';
const MEMBER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_MEMBER_ID = '66666666-6666-4666-8666-666666666666';
const PROJECT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_PROJECT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const TIMESTAMP = new Date('2026-12-20T10:00:00.000Z');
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
    status: 'PLANNING',
    startDate: new Date('2026-12-01T00:00:00.000Z'),
    endDate: new Date('2027-01-15T00:00:00.000Z'),
    managerId: MANAGER_ID,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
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

const MANAGER_SCOPE = {
  OR: [{ managerId: MANAGER_ID }, { members: { some: { userId: MANAGER_ID } } }],
};
const MEMBER_SCOPE = { members: { some: { userId: MEMBER_ID } } };

beforeEach(() => {
  vi.resetAllMocks();
  prisma.$transaction.mockImplementation(async (callback) => callback(prisma));
});

describe('POST /api/projects', () => {
  it('lets an admin create a project for a chosen active manager', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(adminUser())
      .mockResolvedValueOnce(managerUser());
    prisma.project.create.mockResolvedValue(
      makeProject({ manager: managerUser(), status: 'ACTIVE' }),
    );

    const response = await request(app)
      .post('/api/projects')
      .set('Authorization', authHeader(adminUser()))
      .send({ name: '  Apollo Launch  ', status: 'ACTIVE', managerId: MANAGER_ID });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe('Project created successfully.');
    expect(response.body.data.project).toMatchObject({
      id: PROJECT_ID,
      name: 'Apollo Launch',
      managerId: MANAGER_ID,
      status: 'ACTIVE',
    });
    expect(response.body.data.project.manager).toEqual({
      id: MANAGER_ID,
      name: 'Manager User',
      email: 'manager@example.com',
      role: 'MANAGER',
      isActive: true,
      createdAt: TIMESTAMP.toISOString(),
      updatedAt: TIMESTAMP.toISOString(),
    });
    expect(JSON.stringify(response.body)).not.toContain(HASH);

    expect(prisma.project.create).toHaveBeenCalledWith({
      data: {
        name: 'Apollo Launch',
        description: null,
        status: 'ACTIVE',
        startDate: null,
        endDate: null,
        managerId: MANAGER_ID,
        members: { create: { userId: MANAGER_ID } },
      },
      include: { manager: { select: SAFE_USER_SELECT } },
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('makes the admin the manager when managerId is omitted', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(adminUser())
      .mockResolvedValueOnce(adminUser());
    prisma.project.create.mockResolvedValue(
      makeProject({ managerId: ADMIN_ID, manager: adminUser() }),
    );

    const response = await request(app)
      .post('/api/projects')
      .set('Authorization', authHeader(adminUser()))
      .send({ name: 'Admin Owned Project' });

    expect(response.status).toBe(201);
    expect(prisma.project.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          managerId: ADMIN_ID,
          status: 'PLANNING',
          members: { create: { userId: ADMIN_ID } },
        }),
      }),
    );
  });

  it('lets a manager create a project and always makes them the manager and a member', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(managerUser())
      .mockResolvedValueOnce(managerUser());
    prisma.project.create.mockResolvedValue(
      makeProject({ name: 'Manager Project', manager: managerUser() }),
    );

    const response = await request(app)
      .post('/api/projects')
      .set('Authorization', authHeader(managerUser()))
      .send({ name: 'Manager Project' });

    expect(response.status).toBe(201);
    expect(response.body.data.project.managerId).toBe(MANAGER_ID);
    expect(prisma.project.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          managerId: MANAGER_ID,
          members: { create: { userId: MANAGER_ID } },
        }),
      }),
    );
  });

  it('accepts a manager sending their own id as managerId', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(managerUser())
      .mockResolvedValueOnce(managerUser());
    prisma.project.create.mockResolvedValue(makeProject({ manager: managerUser() }));

    const response = await request(app)
      .post('/api/projects')
      .set('Authorization', authHeader(managerUser()))
      .send({ name: 'Own Project', managerId: MANAGER_ID });

    expect(response.status).toBe(201);
  });

  it('prevents a manager from assigning another user as manager', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());

    const response = await request(app)
      .post('/api/projects')
      .set('Authorization', authHeader(managerUser()))
      .send({ name: 'Hijacked Project', managerId: OTHER_MANAGER_ID });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      success: false,
      message: 'Managers cannot create projects for another manager.',
      errors: [],
    });
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
    expect(prisma.project.create).not.toHaveBeenCalled();
  });

  it('forbids a team member from creating projects', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(memberUser());

    const response = await request(app)
      .post('/api/projects')
      .set('Authorization', authHeader(memberUser()))
      .send({ name: 'Member Project' });

    expect(response.status).toBe(403);
    expect(response.body.message).toBe('You do not have permission to access this resource.');
    expect(prisma.project.create).not.toHaveBeenCalled();
  });

  it('requires authentication', async () => {
    const response = await request(app).post('/api/projects').send({ name: 'No Token' });

    expect(response.status).toBe(401);
    expect(prisma.project.create).not.toHaveBeenCalled();
  });

  it.each([
    ['empty name', { name: '' }],
    ['whitespace name', { name: '   ' }],
    ['missing name', { status: 'ACTIVE' }],
    ['invalid status', { name: 'Valid Name', status: 'DONE' }],
    ['invalid start date', { name: 'Valid Name', startDate: 'not-a-date' }],
    ['invalid calendar day', { name: 'Valid Name', endDate: '2026-02-30' }],
    [
      'end date before start date',
      { name: 'Valid Name', startDate: '2027-02-01', endDate: '2027-01-01' },
    ],
    ['invalid manager UUID', { name: 'Valid Name', managerId: 'not-a-uuid' }],
    ['unexpected field', { name: 'Valid Name', ownerId: ADMIN_ID }],
  ])('rejects invalid input: %s', async (_label, body) => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());

    const response = await request(app)
      .post('/api/projects')
      .set('Authorization', authHeader(adminUser()))
      .send(body);

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.errors.length).toBeGreaterThan(0);
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
    expect(prisma.project.create).not.toHaveBeenCalled();
  });

  it('rejects a missing manager', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser()).mockResolvedValueOnce(null);

    const response = await request(app)
      .post('/api/projects')
      .set('Authorization', authHeader(adminUser()))
      .send({ name: 'No Manager Project', managerId: OTHER_MANAGER_ID });

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual([
      { path: 'managerId', message: 'Selected manager does not exist' },
    ]);
    expect(prisma.project.create).not.toHaveBeenCalled();
  });

  it('rejects an inactive manager', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(adminUser())
      .mockResolvedValueOnce(makeUser({ ...otherManagerUser(), isActive: false }));

    const response = await request(app)
      .post('/api/projects')
      .set('Authorization', authHeader(adminUser()))
      .send({ name: 'Inactive Manager Project', managerId: OTHER_MANAGER_ID });

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual([
      { path: 'managerId', message: 'Selected manager is not active' },
    ]);
    expect(prisma.project.create).not.toHaveBeenCalled();
  });
});

describe('GET /api/projects', () => {
  it('lets an admin see all projects with pagination metadata', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findMany.mockResolvedValue([
      makeProject({ manager: managerUser() }),
      makeProject({ id: OTHER_PROJECT_ID, name: 'Second', manager: otherManagerUser() }),
    ]);
    prisma.project.count.mockResolvedValue(2);

    const response = await request(app)
      .get('/api/projects')
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe('Projects retrieved successfully.');
    expect(response.body.data.projects).toHaveLength(2);
    expect(response.body.data.projects[0].manager.email).toBe('manager@example.com');
    expect(response.body.data.pagination).toEqual({
      page: 1,
      limit: 20,
      total: 2,
      totalPages: 1,
    });
    expect(JSON.stringify(response.body)).not.toContain(HASH);

    expect(prisma.project.findMany).toHaveBeenCalledWith({
      where: {},
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: 0,
      take: 20,
      include: { manager: { select: SAFE_USER_SELECT } },
    });
    expect(prisma.project.count).toHaveBeenCalledWith({ where: {} });
  });

  it('limits a manager to projects they manage or belong to', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findMany.mockResolvedValue([makeProject({ manager: managerUser() })]);
    prisma.project.count.mockResolvedValue(1);

    const response = await request(app)
      .get('/api/projects')
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(200);
    expect(prisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: MANAGER_SCOPE }),
    );
    expect(prisma.project.count).toHaveBeenCalledWith({ where: MANAGER_SCOPE });
  });

  it('limits a team member to projects they belong to', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(memberUser());
    prisma.project.findMany.mockResolvedValue([makeProject()]);
    prisma.project.count.mockResolvedValue(1);

    const response = await request(app)
      .get('/api/projects')
      .set('Authorization', authHeader(memberUser()));

    expect(response.status).toBe(200);
    expect(prisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: MEMBER_SCOPE }),
    );
  });

  it('applies page and limit query parameters', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findMany.mockResolvedValue([]);
    prisma.project.count.mockResolvedValue(12);

    const response = await request(app)
      .get('/api/projects?page=2&limit=5')
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    expect(response.body.data.pagination).toEqual({
      page: 2,
      limit: 5,
      total: 12,
      totalPages: 3,
    });
    expect(prisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 5, take: 5 }),
    );
  });

  it('searches by name and filters by status', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findMany.mockResolvedValue([]);
    prisma.project.count.mockResolvedValue(0);

    const response = await request(app)
      .get('/api/projects?search=apollo&status=ACTIVE')
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    expect(prisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            { name: { contains: 'apollo', mode: 'insensitive' } },
            { status: 'ACTIVE' },
          ],
        },
      }),
    );
  });

  it('combines the role scope with search and status filters', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findMany.mockResolvedValue([]);
    prisma.project.count.mockResolvedValue(0);

    const response = await request(app)
      .get('/api/projects?search=apollo&status=ON_HOLD')
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(200);
    expect(prisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            MANAGER_SCOPE,
            { name: { contains: 'apollo', mode: 'insensitive' } },
            { status: 'ON_HOLD' },
          ],
        },
      }),
    );
  });

  it('sorts by an allowed field and order', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findMany.mockResolvedValue([]);
    prisma.project.count.mockResolvedValue(0);

    const response = await request(app)
      .get('/api/projects?sortBy=endDate&sortOrder=asc')
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    expect(prisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ endDate: 'asc' }, { id: 'asc' }],
      }),
    );
  });

  it.each([
    'status=UNKNOWN',
    'sortBy=managerId',
    'sortOrder=sideways',
    'page=0',
    'limit=101',
    'page=abc',
    'limit=1.5',
    'unknown=value',
  ])('rejects invalid query parameters: %s', async (query) => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());

    const response = await request(app)
      .get(`/api/projects?${query}`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.errors.length).toBeGreaterThan(0);
    expect(prisma.project.findMany).not.toHaveBeenCalled();
  });

  it('requires a token', async () => {
    const response = await request(app).get('/api/projects');

    expect(response.status).toBe(401);
    expect(prisma.project.findMany).not.toHaveBeenCalled();
  });
});

describe('GET /api/projects/:id', () => {
  it('returns project details, members and task counts to a member', async () => {
    const accessProject = makeProject({
      managerId: MANAGER_ID,
      members: [{ id: 'membership-1', userId: MEMBER_ID }],
    });
    const detailsProject = makeProject({
      managerId: MANAGER_ID,
      manager: managerUser(),
      members: [
        {
          id: 'membership-2',
          projectId: PROJECT_ID,
          userId: MANAGER_ID,
          joinedAt: TIMESTAMP,
          user: managerUser(),
        },
        {
          id: 'membership-1',
          projectId: PROJECT_ID,
          userId: MEMBER_ID,
          joinedAt: TIMESTAMP,
          user: memberUser(),
        },
      ],
    });

    prisma.user.findUnique.mockResolvedValueOnce(memberUser());
    prisma.project.findUnique.mockResolvedValueOnce(accessProject).mockResolvedValueOnce(detailsProject);
    prisma.task.groupBy.mockResolvedValue([
      { status: 'TODO', _count: { _all: 2 } },
      { status: 'COMPLETED', _count: { _all: 1 } },
    ]);

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(memberUser()));

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe('Project retrieved successfully.');
    expect(response.body.data.project).toMatchObject({
      id: PROJECT_ID,
      name: 'Apollo Launch',
      managerId: MANAGER_ID,
    });
    expect(response.body.data.project.manager.email).toBe('manager@example.com');
    expect(response.body.data.project.members).toHaveLength(2);
    expect(response.body.data.project.members[0].user.email).toBe('manager@example.com');
    expect(response.body.data.taskCounts).toEqual({
      TODO: 2,
      IN_PROGRESS: 0,
      COMPLETED: 1,
      total: 3,
    });
    expect(JSON.stringify(response.body)).not.toContain(HASH);
    expect(prisma.task.groupBy).toHaveBeenCalledWith({
      by: ['status'],
      where: { projectId: PROJECT_ID },
      _count: { _all: true },
    });
  });

  it('lets a manager view a project they belong to but do not manage', async () => {
    const accessProject = makeProject({
      managerId: OTHER_MANAGER_ID,
      members: [{ id: 'membership-1', userId: MANAGER_ID }],
    });
    const detailsProject = makeProject({
      managerId: OTHER_MANAGER_ID,
      manager: otherManagerUser(),
      members: [
        {
          id: 'membership-1',
          projectId: PROJECT_ID,
          userId: MANAGER_ID,
          joinedAt: TIMESTAMP,
          user: managerUser(),
        },
      ],
    });

    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValueOnce(accessProject).mockResolvedValueOnce(detailsProject);
    prisma.task.groupBy.mockResolvedValue([]);

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(200);
    expect(response.body.data.taskCounts).toEqual({
      TODO: 0,
      IN_PROGRESS: 0,
      COMPLETED: 0,
      total: 0,
    });
  });

  it('lets an admin view any project', async () => {
    const accessProject = makeProject({
      managerId: OTHER_MANAGER_ID,
      members: [],
    });
    const detailsProject = makeProject({
      managerId: OTHER_MANAGER_ID,
      manager: otherManagerUser(),
      members: [],
    });

    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValueOnce(accessProject).mockResolvedValueOnce(detailsProject);
    prisma.task.groupBy.mockResolvedValue([]);

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    expect(response.body.data.project.id).toBe(PROJECT_ID);
  });

  it.each([
    ['an unrelated team member', () => memberUser()],
    ['a manager who is not a member', () => managerUser()],
  ])('returns 404 to %s and loads no details', async (_label, getUser) => {
    prisma.user.findUnique.mockResolvedValueOnce(getUser());
    prisma.project.findUnique.mockResolvedValueOnce(
      makeProject({ managerId: OTHER_MANAGER_ID, members: [] }),
    );

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(getUser()));

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      success: false,
      message: 'Project not found.',
      errors: [],
    });
    expect(prisma.project.findUnique).toHaveBeenCalledTimes(1);
    expect(prisma.task.groupBy).not.toHaveBeenCalled();
  });

  it('returns 404 when the project does not exist', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValueOnce(null);

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(404);
    expect(response.body.message).toBe('Project not found.');
    expect(prisma.project.findUnique).toHaveBeenCalledTimes(1);
    expect(prisma.task.groupBy).not.toHaveBeenCalled();
  });

  it('rejects an invalid project UUID without querying the database', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(memberUser());

    const response = await request(app)
      .get('/api/projects/not-a-uuid')
      .set('Authorization', authHeader(memberUser()));

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.errors[0].path).toBe('id');
    expect(prisma.project.findUnique).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/projects/:id', () => {
  it('lets an admin update project details', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject());
    prisma.project.update.mockResolvedValue(
      makeProject({ name: 'Updated Name', status: 'ACTIVE', manager: managerUser() }),
    );

    const response = await request(app)
      .patch(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(adminUser()))
      .send({ name: 'Updated Name', status: 'ACTIVE' });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe('Project updated successfully.');
    expect(response.body.data.project).toMatchObject({
      name: 'Updated Name',
      status: 'ACTIVE',
    });
    expect(prisma.project.update).toHaveBeenCalledWith({
      where: { id: PROJECT_ID },
      data: { name: 'Updated Name', status: 'ACTIVE' },
      include: { manager: { select: SAFE_USER_SELECT } },
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('lets an admin change the manager and adds the new manager as a member', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(adminUser())
      .mockResolvedValueOnce(otherManagerUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject());
    prisma.project.update.mockResolvedValue(
      makeProject({ managerId: OTHER_MANAGER_ID, manager: otherManagerUser() }),
    );
    prisma.projectMember.upsert.mockResolvedValue({});

    const response = await request(app)
      .patch(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(adminUser()))
      .send({ managerId: OTHER_MANAGER_ID });

    expect(response.status).toBe(200);
    expect(response.body.data.project.managerId).toBe(OTHER_MANAGER_ID);
    expect(prisma.project.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { managerId: OTHER_MANAGER_ID } }),
    );
    expect(prisma.projectMember.upsert).toHaveBeenCalledWith({
      where: { projectId_userId: { projectId: PROJECT_ID, userId: OTHER_MANAGER_ID } },
      update: {},
      create: { projectId: PROJECT_ID, userId: OTHER_MANAGER_ID },
    });
  });

  it('rejects an admin manager change to a missing or inactive manager', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser()).mockResolvedValueOnce(null);
    prisma.project.findUnique.mockResolvedValueOnce(makeProject());

    const missing = await request(app)
      .patch(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(adminUser()))
      .send({ managerId: OTHER_MANAGER_ID });
    expect(missing.status).toBe(400);
    expect(missing.body.errors[0].path).toBe('managerId');

    prisma.user.findUnique
      .mockResolvedValueOnce(adminUser())
      .mockResolvedValueOnce(makeUser({ ...otherManagerUser(), isActive: false }));
    prisma.project.findUnique.mockResolvedValueOnce(makeProject());

    const inactive = await request(app)
      .patch(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(adminUser()))
      .send({ managerId: OTHER_MANAGER_ID });
    expect(inactive.status).toBe(400);
    expect(inactive.body.errors[0].path).toBe('managerId');
    expect(prisma.project.update).not.toHaveBeenCalled();
  });

  it('lets a manager update a project they manage', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject({ managerId: MANAGER_ID }));
    prisma.project.update.mockResolvedValue(
      makeProject({
        managerId: MANAGER_ID,
        description: 'New description',
        endDate: new Date('2027-02-01T00:00:00.000Z'),
        manager: managerUser(),
      }),
    );

    const response = await request(app)
      .patch(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(managerUser()))
      .send({ description: 'New description', endDate: '2027-02-01' });

    expect(response.status).toBe(200);
    expect(prisma.project.update).toHaveBeenCalledWith({
      where: { id: PROJECT_ID },
      data: {
        description: 'New description',
        endDate: new Date('2027-02-01T00:00:00.000Z'),
      },
      include: { manager: { select: SAFE_USER_SELECT } },
    });
  });

  it('forbids a manager from editing an unrelated project, even when they are a member', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValueOnce(
      makeProject({
        managerId: OTHER_MANAGER_ID,
        members: [{ id: 'membership-1', userId: MANAGER_ID }],
      }),
    );

    const response = await request(app)
      .patch(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(managerUser()))
      .send({ name: 'Not Allowed' });

    expect(response.status).toBe(403);
    expect(response.body.message).toBe('You do not have permission to access this resource.');
    expect(prisma.project.update).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('forbids a team member from editing projects', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(memberUser());

    const response = await request(app)
      .patch(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(memberUser()))
      .send({ name: 'Not Allowed' });

    expect(response.status).toBe(403);
    expect(response.body.message).toBe('You do not have permission to access this resource.');
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
    expect(prisma.project.findUnique).not.toHaveBeenCalled();
    expect(prisma.project.update).not.toHaveBeenCalled();
  });

  it('prevents a manager from transferring project ownership', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject({ managerId: MANAGER_ID }));

    const response = await request(app)
      .patch(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(managerUser()))
      .send({ managerId: OTHER_MANAGER_ID });

    expect(response.status).toBe(403);
    expect(response.body.message).toBe('Managers cannot change the project manager.');
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
    expect(prisma.project.update).not.toHaveBeenCalled();
  });

  it('allows a manager to send their own id as managerId without a change', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject({ managerId: MANAGER_ID }));
    prisma.project.update.mockResolvedValue(
      makeProject({ managerId: MANAGER_ID, name: 'Renamed', manager: managerUser() }),
    );

    const response = await request(app)
      .patch(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(managerUser()))
      .send({ name: 'Renamed', managerId: MANAGER_ID });

    expect(response.status).toBe(200);
    expect(prisma.project.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { name: 'Renamed' } }),
    );
    expect(prisma.projectMember.upsert).not.toHaveBeenCalled();
  });

  it.each([
    ['empty body', {}],
    ['invalid status', { status: 'DONE' }],
    ['invalid date', { startDate: 'not-a-date' }],
    ['end date before start date', { startDate: '2027-03-01', endDate: '2027-02-01' }],
    ['empty name', { name: '   ' }],
    ['invalid manager UUID', { managerId: 'not-a-uuid' }],
    ['unexpected field', { ownerId: ADMIN_ID }],
  ])('rejects invalid update input: %s', async (_label, body) => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());

    const response = await request(app)
      .patch(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(adminUser()))
      .send(body);

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.errors.length).toBeGreaterThan(0);
    expect(prisma.project.findUnique).not.toHaveBeenCalled();
    expect(prisma.project.update).not.toHaveBeenCalled();
  });

  it('rejects an end date earlier than the stored start date', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValueOnce(
      makeProject({
        startDate: new Date('2027-05-01T00:00:00.000Z'),
        endDate: new Date('2027-06-01T00:00:00.000Z'),
      }),
    );

    const response = await request(app)
      .patch(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(adminUser()))
      .send({ endDate: '2027-04-01' });

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual([
      { path: 'endDate', message: 'End date cannot be earlier than start date' },
    ]);
    expect(prisma.project.update).not.toHaveBeenCalled();
  });

  it('returns 404 when updating a missing project', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValueOnce(null);

    const response = await request(app)
      .patch(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(adminUser()))
      .send({ name: 'Ghost' });

    expect(response.status).toBe(404);
    expect(response.body.message).toBe('Project not found.');
    expect(prisma.project.update).not.toHaveBeenCalled();
  });

  it('rejects an invalid project UUID without querying projects', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());

    const response = await request(app)
      .patch('/api/projects/not-a-uuid')
      .set('Authorization', authHeader(adminUser()))
      .send({ name: 'Renamed' });

    expect(response.status).toBe(400);
    expect(response.body.errors[0].path).toBe('id');
    expect(prisma.project.findUnique).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/projects/:id', () => {
  it('lets an admin delete a project without tasks', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject());
    prisma.task.count.mockResolvedValue(0);
    prisma.project.delete.mockResolvedValue(makeProject());

    const response = await request(app)
      .delete(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      message: 'Project deleted successfully.',
      data: { id: PROJECT_ID },
    });
    expect(prisma.task.count).toHaveBeenCalledWith({ where: { projectId: PROJECT_ID } });
    expect(prisma.project.delete).toHaveBeenCalledWith({ where: { id: PROJECT_ID } });
  });

  it('lets a manager delete a project they manage', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject({ managerId: MANAGER_ID }));
    prisma.task.count.mockResolvedValue(0);
    prisma.project.delete.mockResolvedValue(makeProject({ managerId: MANAGER_ID }));

    const response = await request(app)
      .delete(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(200);
    expect(prisma.project.delete).toHaveBeenCalledWith({ where: { id: PROJECT_ID } });
  });

  it('forbids a manager from deleting an unrelated project', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValueOnce(
      makeProject({ managerId: OTHER_MANAGER_ID }),
    );

    const response = await request(app)
      .delete(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(403);
    expect(response.body.message).toBe('You do not have permission to access this resource.');
    expect(prisma.task.count).not.toHaveBeenCalled();
    expect(prisma.project.delete).not.toHaveBeenCalled();
  });

  it('forbids a team member from deleting projects', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(memberUser());

    const response = await request(app)
      .delete(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(memberUser()));

    expect(response.status).toBe(403);
    expect(prisma.project.findUnique).not.toHaveBeenCalled();
    expect(prisma.project.delete).not.toHaveBeenCalled();
  });

  it('returns 404 when deleting a missing project', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValueOnce(null);

    const response = await request(app)
      .delete(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(404);
    expect(response.body.message).toBe('Project not found.');
    expect(prisma.project.delete).not.toHaveBeenCalled();
  });

  it('returns 409 when tasks prevent deletion', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject());
    prisma.task.count.mockResolvedValue(2);

    const response = await request(app)
      .delete(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      success: false,
      message: 'Cannot delete a project that still has tasks. Delete or move the tasks first.',
      errors: [],
    });
    expect(prisma.project.delete).not.toHaveBeenCalled();
  });

  it('maps a foreign key conflict on delete to 409', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject());
    prisma.task.count.mockResolvedValue(0);
    prisma.project.delete.mockRejectedValue(
      Object.assign(new Error('Foreign key constraint failed'), { code: 'P2003' }),
    );

    const response = await request(app)
      .delete(`/api/projects/${PROJECT_ID}`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(409);
    expect(response.body.message).toBe(
      'Cannot delete a project that still has tasks. Delete or move the tasks first.',
    );
  });
});

describe('GET /api/projects/:id/members', () => {
  it('lets the project manager list members with safe user details', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValueOnce(
      makeProject({
        managerId: MANAGER_ID,
        members: [{ id: 'membership-1', userId: MANAGER_ID }],
      }),
    );
    prisma.projectMember.findMany.mockResolvedValue([
      {
        id: 'membership-1',
        projectId: PROJECT_ID,
        userId: MANAGER_ID,
        joinedAt: TIMESTAMP,
        user: managerUser(),
      },
      {
        id: 'membership-2',
        projectId: PROJECT_ID,
        userId: MEMBER_ID,
        joinedAt: TIMESTAMP,
        user: memberUser(),
      },
    ]);

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}/members`)
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.members).toHaveLength(2);
    expect(response.body.data.members[1]).toMatchObject({
      id: 'membership-2',
      projectId: PROJECT_ID,
      userId: MEMBER_ID,
      user: {
        id: MEMBER_ID,
        name: 'Demo Member',
        email: 'member@example.com',
        role: 'TEAM_MEMBER',
        isActive: true,
      },
    });
    expect(response.body.data.members[1].user).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(response.body)).not.toContain(HASH);
    expect(prisma.projectMember.findMany).toHaveBeenCalledWith({
      where: { projectId: PROJECT_ID },
      include: { user: { select: SAFE_USER_SELECT } },
      orderBy: { joinedAt: 'asc' },
    });
  });

  it('lets a project member list members', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(memberUser());
    prisma.project.findUnique.mockResolvedValueOnce(
      makeProject({
        managerId: MANAGER_ID,
        members: [{ id: 'membership-1', userId: MEMBER_ID }],
      }),
    );
    prisma.projectMember.findMany.mockResolvedValue([
      {
        id: 'membership-1',
        projectId: PROJECT_ID,
        userId: MEMBER_ID,
        joinedAt: TIMESTAMP,
        user: memberUser(),
      },
    ]);

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}/members`)
      .set('Authorization', authHeader(memberUser()));

    expect(response.status).toBe(200);
    expect(response.body.data.members).toHaveLength(1);
  });

  it('returns 404 to a user who cannot view the project', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(memberUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject({ members: [] }));

    const response = await request(app)
      .get(`/api/projects/${PROJECT_ID}/members`)
      .set('Authorization', authHeader(memberUser()));

    expect(response.status).toBe(404);
    expect(response.body.message).toBe('Project not found.');
    expect(prisma.projectMember.findMany).not.toHaveBeenCalled();
  });

  it('rejects an invalid project UUID', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());

    const response = await request(app)
      .get('/api/projects/not-a-uuid/members')
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(400);
    expect(response.body.errors[0].path).toBe('id');
    expect(prisma.project.findUnique).not.toHaveBeenCalled();
  });
});

describe('POST /api/projects/:id/members', () => {
  it('lets the project manager add an active user', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(managerUser())
      .mockResolvedValueOnce(otherMemberUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject({ managerId: MANAGER_ID }));
    prisma.projectMember.findUnique.mockResolvedValueOnce(null);
    prisma.projectMember.create.mockResolvedValue({
      id: 'membership-new',
      projectId: PROJECT_ID,
      userId: OTHER_MEMBER_ID,
      joinedAt: TIMESTAMP,
      user: otherMemberUser(),
    });

    const response = await request(app)
      .post(`/api/projects/${PROJECT_ID}/members`)
      .set('Authorization', authHeader(managerUser()))
      .send({ userId: OTHER_MEMBER_ID });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe('Project member added successfully.');
    expect(response.body.data.member).toMatchObject({
      id: 'membership-new',
      projectId: PROJECT_ID,
      userId: OTHER_MEMBER_ID,
      user: { id: OTHER_MEMBER_ID, email: 'other.member@example.com' },
    });
    expect(response.body.data.member.user).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(response.body)).not.toContain(HASH);
    expect(prisma.projectMember.create).toHaveBeenCalledWith({
      data: { projectId: PROJECT_ID, userId: OTHER_MEMBER_ID },
      include: { user: { select: SAFE_USER_SELECT } },
    });
  });

  it('lets an admin add a member to any project', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(adminUser())
      .mockResolvedValueOnce(otherMemberUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject({ managerId: OTHER_MANAGER_ID }));
    prisma.projectMember.findUnique.mockResolvedValueOnce(null);
    prisma.projectMember.create.mockResolvedValue({
      id: 'membership-new',
      projectId: PROJECT_ID,
      userId: OTHER_MEMBER_ID,
      joinedAt: TIMESTAMP,
      user: otherMemberUser(),
    });

    const response = await request(app)
      .post(`/api/projects/${PROJECT_ID}/members`)
      .set('Authorization', authHeader(adminUser()))
      .send({ userId: OTHER_MEMBER_ID });

    expect(response.status).toBe(201);
    expect(prisma.projectMember.create).toHaveBeenCalledTimes(1);
  });

  it('rejects a duplicate membership with 409', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(managerUser())
      .mockResolvedValueOnce(otherMemberUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject({ managerId: MANAGER_ID }));
    prisma.projectMember.findUnique.mockResolvedValueOnce({ id: 'membership-1' });

    const response = await request(app)
      .post(`/api/projects/${PROJECT_ID}/members`)
      .set('Authorization', authHeader(managerUser()))
      .send({ userId: OTHER_MEMBER_ID });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      success: false,
      message: 'This user is already a project member.',
      errors: [],
    });
    expect(prisma.projectMember.create).not.toHaveBeenCalled();
  });

  it('maps a unique constraint race on membership create to 409', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(managerUser())
      .mockResolvedValueOnce(otherMemberUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject({ managerId: MANAGER_ID }));
    prisma.projectMember.findUnique.mockResolvedValueOnce(null);
    prisma.projectMember.create.mockRejectedValue(
      Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }),
    );

    const response = await request(app)
      .post(`/api/projects/${PROJECT_ID}/members`)
      .set('Authorization', authHeader(managerUser()))
      .send({ userId: OTHER_MEMBER_ID });

    expect(response.status).toBe(409);
    expect(response.body.message).toBe('This user is already a project member.');
  });

  it('returns 404 when the user to add does not exist', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(managerUser())
      .mockResolvedValueOnce(null);
    prisma.project.findUnique.mockResolvedValueOnce(makeProject({ managerId: MANAGER_ID }));

    const response = await request(app)
      .post(`/api/projects/${PROJECT_ID}/members`)
      .set('Authorization', authHeader(managerUser()))
      .send({ userId: OTHER_MEMBER_ID });

    expect(response.status).toBe(404);
    expect(response.body.message).toBe('User not found.');
    expect(prisma.projectMember.create).not.toHaveBeenCalled();
  });

  it('rejects an inactive user with 400', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(managerUser())
      .mockResolvedValueOnce(makeUser({ ...otherMemberUser(), isActive: false }));
    prisma.project.findUnique.mockResolvedValueOnce(makeProject({ managerId: MANAGER_ID }));

    const response = await request(app)
      .post(`/api/projects/${PROJECT_ID}/members`)
      .set('Authorization', authHeader(managerUser()))
      .send({ userId: OTHER_MEMBER_ID });

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual([
      { path: 'userId', message: 'Selected user is not active' },
    ]);
    expect(prisma.projectMember.create).not.toHaveBeenCalled();
  });

  it.each([
    ['invalid user UUID', { userId: 'not-a-uuid' }],
    ['unexpected field', { userId: OTHER_MEMBER_ID, role: 'ADMIN' }],
  ])('rejects invalid membership body: %s', async (_label, body) => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());

    const response = await request(app)
      .post(`/api/projects/${PROJECT_ID}/members`)
      .set('Authorization', authHeader(managerUser()))
      .send(body);

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.errors.length).toBeGreaterThan(0);
    expect(prisma.project.findUnique).not.toHaveBeenCalled();
    expect(prisma.projectMember.create).not.toHaveBeenCalled();
  });

  it('forbids a team member from adding members', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(memberUser());

    const response = await request(app)
      .post(`/api/projects/${PROJECT_ID}/members`)
      .set('Authorization', authHeader(memberUser()))
      .send({ userId: OTHER_MEMBER_ID });

    expect(response.status).toBe(403);
    expect(response.body.message).toBe('You do not have permission to access this resource.');
    expect(prisma.project.findUnique).not.toHaveBeenCalled();
    expect(prisma.projectMember.create).not.toHaveBeenCalled();
  });

  it('forbids a manager from changing members of a project they do not manage', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValueOnce(
      makeProject({
        managerId: OTHER_MANAGER_ID,
        members: [{ id: 'membership-1', userId: MANAGER_ID }],
      }),
    );

    const response = await request(app)
      .post(`/api/projects/${PROJECT_ID}/members`)
      .set('Authorization', authHeader(managerUser()))
      .send({ userId: OTHER_MEMBER_ID });

    expect(response.status).toBe(403);
    expect(response.body.message).toBe('You do not have permission to access this resource.');
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
    expect(prisma.projectMember.create).not.toHaveBeenCalled();
  });

  it('rejects an invalid project UUID', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());

    const response = await request(app)
      .post('/api/projects/not-a-uuid/members')
      .set('Authorization', authHeader(managerUser()))
      .send({ userId: OTHER_MEMBER_ID });

    expect(response.status).toBe(400);
    expect(response.body.errors[0].path).toBe('id');
    expect(prisma.project.findUnique).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/projects/:id/members/:userId', () => {
  it('lets the project manager remove a member', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject({ managerId: MANAGER_ID }));
    prisma.projectMember.findUnique.mockResolvedValueOnce({ id: 'membership-1' });
    prisma.projectMember.delete.mockResolvedValue({ id: 'membership-1' });

    const response = await request(app)
      .delete(`/api/projects/${PROJECT_ID}/members/${MEMBER_ID}`)
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      message: 'Project member removed successfully.',
      data: { userId: MEMBER_ID },
    });
    expect(prisma.projectMember.delete).toHaveBeenCalledWith({
      where: { projectId_userId: { projectId: PROJECT_ID, userId: MEMBER_ID } },
    });
  });

  it('lets an admin remove a member from any project', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject({ managerId: OTHER_MANAGER_ID }));
    prisma.projectMember.findUnique.mockResolvedValueOnce({ id: 'membership-1' });
    prisma.projectMember.delete.mockResolvedValue({ id: 'membership-1' });

    const response = await request(app)
      .delete(`/api/projects/${PROJECT_ID}/members/${MEMBER_ID}`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    expect(prisma.projectMember.delete).toHaveBeenCalledTimes(1);
  });

  it('returns 404 when the membership does not exist', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject({ managerId: MANAGER_ID }));
    prisma.projectMember.findUnique.mockResolvedValueOnce(null);

    const response = await request(app)
      .delete(`/api/projects/${PROJECT_ID}/members/${MEMBER_ID}`)
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(404);
    expect(response.body.message).toBe('Project member not found.');
    expect(prisma.projectMember.delete).not.toHaveBeenCalled();
  });

  it('prevents the project manager from removing themselves', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject({ managerId: MANAGER_ID }));

    const response = await request(app)
      .delete(`/api/projects/${PROJECT_ID}/members/${MANAGER_ID}`)
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      success: false,
      message: 'The project manager cannot be removed from the project.',
      errors: [],
    });
    expect(prisma.projectMember.findUnique).not.toHaveBeenCalled();
    expect(prisma.projectMember.delete).not.toHaveBeenCalled();
  });

  it('prevents an admin from removing the project manager', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.project.findUnique.mockResolvedValueOnce(makeProject({ managerId: MANAGER_ID }));

    const response = await request(app)
      .delete(`/api/projects/${PROJECT_ID}/members/${MANAGER_ID}`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(409);
    expect(response.body.message).toBe('The project manager cannot be removed from the project.');
    expect(prisma.projectMember.delete).not.toHaveBeenCalled();
  });

  it('forbids a team member from removing members', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(memberUser());

    const response = await request(app)
      .delete(`/api/projects/${PROJECT_ID}/members/${OTHER_MEMBER_ID}`)
      .set('Authorization', authHeader(memberUser()));

    expect(response.status).toBe(403);
    expect(prisma.project.findUnique).not.toHaveBeenCalled();
    expect(prisma.projectMember.delete).not.toHaveBeenCalled();
  });

  it('forbids a manager from removing members of a project they do not manage', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValueOnce(
      makeProject({ managerId: OTHER_MANAGER_ID }),
    );

    const response = await request(app)
      .delete(`/api/projects/${PROJECT_ID}/members/${MEMBER_ID}`)
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(403);
    expect(prisma.projectMember.findUnique).not.toHaveBeenCalled();
    expect(prisma.projectMember.delete).not.toHaveBeenCalled();
  });

  it('returns 404 when the project does not exist', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());
    prisma.project.findUnique.mockResolvedValueOnce(null);

    const response = await request(app)
      .delete(`/api/projects/${PROJECT_ID}/members/${MEMBER_ID}`)
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(404);
    expect(response.body.message).toBe('Project not found.');
    expect(prisma.projectMember.delete).not.toHaveBeenCalled();
  });

  it.each([
    ['invalid project UUID', `/api/projects/not-a-uuid/members/${MEMBER_ID}`, 'id'],
    ['invalid user UUID', `/api/projects/${PROJECT_ID}/members/not-a-uuid`, 'userId'],
  ])('rejects %s without querying the database', async (_label, path, field) => {
    prisma.user.findUnique.mockResolvedValueOnce(managerUser());

    const response = await request(app)
      .delete(path)
      .set('Authorization', authHeader(managerUser()));

    expect(response.status).toBe(400);
    expect(response.body.errors[0].path).toBe(field);
    expect(prisma.project.findUnique).not.toHaveBeenCalled();
    expect(prisma.projectMember.delete).not.toHaveBeenCalled();
  });
});
