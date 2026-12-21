import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

// Database-independent tests: Prisma is replaced with mocks.
vi.mock('../src/config/prisma.js', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';

const ADMIN_ID = '22222222-2222-4222-8222-222222222222';
const MEMBER_ID = '11111111-1111-4111-8111-111111111111';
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
  vi.clearAllMocks();
});

describe('GET /api/users (ADMIN only)', () => {
  it('returns a paginated list of safe users for an admin', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.user.findMany.mockResolvedValue([makeUser(), adminUser()]);
    prisma.user.count.mockResolvedValue(2);

    const response = await request(app)
      .get('/api/users')
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.pagination).toEqual({ page: 1, limit: 20, total: 2, totalPages: 1 });
    expect(response.body.data.users).toHaveLength(2);
    for (const user of response.body.data.users) {
      expect(user).not.toHaveProperty('passwordHash');
      expect(Object.keys(user).sort()).toEqual(
        ['createdAt', 'email', 'id', 'isActive', 'name', 'role', 'updatedAt'].sort(),
      );
    }
    expect(JSON.stringify(response.body)).not.toContain(HASH);
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      orderBy: { createdAt: 'desc' },
      skip: 0,
      take: 20,
    });
  });

  it('applies page and limit query parameters', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());
    prisma.user.findMany.mockResolvedValue([]);
    prisma.user.count.mockResolvedValue(12);

    const response = await request(app)
      .get('/api/users?page=2&limit=5')
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    expect(response.body.data.pagination).toEqual({ page: 2, limit: 5, total: 12, totalPages: 3 });
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      orderBy: { createdAt: 'desc' },
      skip: 5,
      take: 5,
    });
  });

  it.each(['page=0', 'limit=101', 'page=abc', 'limit=1.5'])('rejects invalid query: %s', async (query) => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());

    const response = await request(app)
      .get(`/api/users?${query}`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.errors.length).toBeGreaterThan(0);
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });

  it('forbids a team member with 403', async () => {
    const member = makeUser();
    prisma.user.findUnique.mockResolvedValueOnce(member);

    const response = await request(app)
      .get('/api/users')
      .set('Authorization', authHeader(member));

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      success: false,
      message: 'You do not have permission to access this resource.',
      errors: [],
    });
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });

  it('uses the database role, not the token role (role downgrade takes effect)', async () => {
    // Token claims ADMIN, but the database now says TEAM_MEMBER.
    prisma.user.findUnique.mockResolvedValueOnce(makeUser({ role: 'TEAM_MEMBER' }));
    const staleAdminToken = tokenFor({ id: MEMBER_ID, role: 'ADMIN' });

    const response = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${staleAdminToken}`);

    expect(response.status).toBe(403);
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });

  it('forbids an inactive admin', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(makeUser({ ...adminUser(), isActive: false }));

    const response = await request(app)
      .get('/api/users')
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(403);
    expect(response.body.message).toBe('This account is inactive. Contact an administrator.');
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });

  it('requires a token', async () => {
    const response = await request(app).get('/api/users');

    expect(response.status).toBe(401);
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });
});

describe('GET /api/users/:id (ADMIN only)', () => {
  it('returns one safe user for an admin', async () => {
    const member = makeUser();
    prisma.user.findUnique.mockResolvedValueOnce(adminUser()).mockResolvedValueOnce(member);

    const response = await request(app)
      .get(`/api/users/${MEMBER_ID}`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.user).toEqual({
      id: MEMBER_ID,
      name: 'Demo Member',
      email: 'member@example.com',
      role: 'TEAM_MEMBER',
      isActive: true,
      createdAt: TIMESTAMP.toISOString(),
      updatedAt: TIMESTAMP.toISOString(),
    });
    expect(response.body.data.user).not.toHaveProperty('passwordHash');
    expect(prisma.user.findUnique).toHaveBeenLastCalledWith({ where: { id: MEMBER_ID } });
  });

  it('returns 404 when the user does not exist', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser()).mockResolvedValueOnce(null);

    const response = await request(app)
      .get(`/api/users/${MEMBER_ID}`)
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      success: false,
      message: 'User not found.',
      errors: [],
    });
  });

  it('returns 400 for an invalid user ID and does not query the database', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(adminUser());

    const response = await request(app)
      .get('/api/users/not-a-uuid')
      .set('Authorization', authHeader(adminUser()));

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.errors[0].path).toBe('id');
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
  });

  it('forbids a team member from reading another user', async () => {
    const member = makeUser();
    prisma.user.findUnique.mockResolvedValueOnce(member);

    const response = await request(app)
      .get(`/api/users/${ADMIN_ID}`)
      .set('Authorization', authHeader(member));

    expect(response.status).toBe(403);
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
  });
});
