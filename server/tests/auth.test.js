import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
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

const PASSWORD = 'StrongPassword123';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const TIMESTAMP = new Date('2026-12-20T10:00:00.000Z');

let passwordHash;

beforeAll(async () => {
  passwordHash = await bcrypt.hash(PASSWORD, env.BCRYPT_ROUNDS);
});

beforeEach(() => {
  vi.clearAllMocks();
});

function makeUser(overrides = {}) {
  return {
    id: USER_ID,
    name: 'Demo User',
    email: 'demo@example.com',
    passwordHash,
    role: 'TEAM_MEMBER',
    isActive: true,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    ...overrides,
  };
}

function signToken(user, options = {}) {
  return jwt.sign({ sub: user.id, role: user.role }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '15m',
    issuer: 'task-team-api',
    audience: 'task-team-client',
    ...options,
  });
}

describe('POST /api/auth/register', () => {
  it('registers a user, hashes the password and returns safe data', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockImplementation(async ({ data }) => ({
      id: USER_ID,
      ...data,
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
    }));

    const response = await request(app).post('/api/auth/register').send({
      name: '  Demo User  ',
      email: '  Demo@Example.COM ',
      password: PASSWORD,
      role: 'ADMIN',
    });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data.user).toEqual({
      id: USER_ID,
      name: 'Demo User',
      email: 'demo@example.com',
      role: 'TEAM_MEMBER',
      isActive: true,
      createdAt: TIMESTAMP.toISOString(),
      updatedAt: TIMESTAMP.toISOString(),
    });
    expect(response.body.data.user).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(response.body)).not.toContain(passwordHash);

    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { email: 'demo@example.com' } });

    const { data } = prisma.user.create.mock.calls[0][0];
    expect(data.email).toBe('demo@example.com');
    expect(data.name).toBe('Demo User');
    // A public caller cannot choose a role, even when the body asks for ADMIN.
    expect(data.role).toBe('TEAM_MEMBER');
    // The stored password is a bcrypt hash, never the plain password.
    expect(data.passwordHash).not.toBe(PASSWORD);
    expect(data.passwordHash).toMatch(/^\$2[aby]\$/);
    await expect(bcrypt.compare(PASSWORD, data.passwordHash)).resolves.toBe(true);
  });

  it('hashes the same password differently for two accounts (random salt)', async () => {
    const { hashPassword } = await import('../src/utils/password.js');
    const first = await hashPassword(PASSWORD);
    const second = await hashPassword(PASSWORD);

    expect(first).not.toBe(second);
    await expect(bcrypt.compare(PASSWORD, first)).resolves.toBe(true);
    await expect(bcrypt.compare(PASSWORD, second)).resolves.toBe(true);
  });

  it.each([
    ['missing all fields', {}, ['name', 'email', 'password']],
    ['invalid email', { name: 'Demo User', email: 'not-an-email', password: PASSWORD }, ['email']],
    ['short name', { name: 'A', email: 'demo@example.com', password: PASSWORD }, ['name']],
    [
      'short password',
      { name: 'Demo User', email: 'demo@example.com', password: 'Short1' },
      ['password'],
    ],
    [
      'password without a number',
      { name: 'Demo User', email: 'demo@example.com', password: 'OnlyLettersHere' },
      ['password'],
    ],
    [
      'password longer than 72 bytes',
      { name: 'Demo User', email: 'demo@example.com', password: `${'a1'.repeat(37)}` },
      ['password'],
    ],
  ])('rejects invalid registration data: %s', async (_label, body, expectedPaths) => {
    const response = await request(app).post('/api/auth/register').send(body);

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe('Validation failed');
    expect(response.body.errors.map((issue) => issue.path).sort()).toEqual(
      [...expectedPaths].sort(),
    );
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('rejects a duplicate email with 409', async () => {
    prisma.user.findUnique.mockResolvedValue(makeUser());

    const response = await request(app).post('/api/auth/register').send({
      name: 'Another User',
      email: 'demo@example.com',
      password: PASSWORD,
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      success: false,
      message: 'An account with this email already exists.',
      errors: [],
    });
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('maps a Prisma unique constraint error (P2002) to 409', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockRejectedValue(Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }));

    const response = await request(app).post('/api/auth/register').send({
      name: 'Demo User',
      email: 'demo@example.com',
      password: PASSWORD,
    });

    expect(response.status).toBe(409);
    expect(response.body.message).toBe('An account with this email already exists.');
  });

  it('does not expose database errors in the response', async () => {
    prisma.user.findUnique.mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:5432'));

    const response = await request(app).post('/api/auth/register').send({
      name: 'Demo User',
      email: 'demo@example.com',
      password: PASSWORD,
    });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      success: false,
      message: 'Internal server error',
      errors: [],
    });
    expect(JSON.stringify(response.body)).not.toContain('ECONNREFUSED');
  });
});

describe('POST /api/auth/login', () => {
  it('logs in with valid credentials and returns a signed JWT', async () => {
    prisma.user.findUnique.mockResolvedValue(makeUser());

    const response = await request(app).post('/api/auth/login').send({
      email: '  Demo@Example.COM ',
      password: PASSWORD,
    });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.tokenType).toBe('Bearer');
    expect(response.body.data.expiresIn).toBe(env.JWT_EXPIRES_IN);
    expect(response.body.data.user).toEqual({
      id: USER_ID,
      name: 'Demo User',
      email: 'demo@example.com',
      role: 'TEAM_MEMBER',
      isActive: true,
      createdAt: TIMESTAMP.toISOString(),
      updatedAt: TIMESTAMP.toISOString(),
    });
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
    expect(JSON.stringify(response.body)).not.toContain(passwordHash);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { email: 'demo@example.com' } });

    const payload = jwt.verify(response.body.data.token, env.JWT_SECRET, {
      algorithms: ['HS256'],
      issuer: 'task-team-api',
      audience: 'task-team-client',
    });
    expect(payload.sub).toBe(USER_ID);
    expect(payload.role).toBe('TEAM_MEMBER');
    expect(typeof payload.exp).toBe('number');
  });

  it('rejects an incorrect password with a generic 401', async () => {
    prisma.user.findUnique.mockResolvedValue(makeUser());

    const response = await request(app).post('/api/auth/login').send({
      email: 'demo@example.com',
      password: 'WrongPassword123',
    });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      success: false,
      message: 'Invalid email or password.',
      errors: [],
    });
  });

  it('rejects an unknown email with the same generic 401', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    const response = await request(app).post('/api/auth/login').send({
      email: 'nobody@example.com',
      password: PASSWORD,
    });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      success: false,
      message: 'Invalid email or password.',
      errors: [],
    });
  });

  it('rejects an inactive account with 403 and returns no token', async () => {
    prisma.user.findUnique.mockResolvedValue(makeUser({ isActive: false }));

    const response = await request(app).post('/api/auth/login').send({
      email: 'demo@example.com',
      password: PASSWORD,
    });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      success: false,
      message: 'This account is inactive. Contact an administrator.',
      errors: [],
    });
    expect(response.body.data).toBeUndefined();
  });

  it('validates the login body', async () => {
    const response = await request(app).post('/api/auth/login').send({ email: 'bad', password: '' });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.errors.map((issue) => issue.path).sort()).toEqual(['email', 'password']);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });
});

describe('GET /api/auth/me', () => {
  it('returns the current user for a valid token, using the role from the database', async () => {
    const user = makeUser({ role: 'MANAGER' });
    prisma.user.findUnique.mockResolvedValue(user);
    // The token says TEAM_MEMBER, but the database now says MANAGER.
    const token = signToken({ id: USER_ID, role: 'TEAM_MEMBER' });

    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.user).toEqual({
      id: USER_ID,
      name: 'Demo User',
      email: 'demo@example.com',
      role: 'MANAGER',
      isActive: true,
      createdAt: TIMESTAMP.toISOString(),
      updatedAt: TIMESTAMP.toISOString(),
    });
    expect(response.body.data.user).not.toHaveProperty('passwordHash');
    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { id: USER_ID } });
  });

  it('rejects a request without a token', async () => {
    const response = await request(app).get('/api/auth/me');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      success: false,
      message: 'Authentication required. Provide a Bearer token.',
      errors: [],
    });
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it.each([
    ['wrong scheme', 'Token abc'],
    ['missing token', 'Bearer'],
    ['too many parts', 'Bearer a b'],
    ['empty header', ''],
  ])('rejects a malformed authorization header: %s', async (_label, header) => {
    const response = await request(app).get('/api/auth/me').set('Authorization', header);

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
    expect(response.body).toHaveProperty('errors');
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('rejects a token with an invalid signature', async () => {
    const token = jwt.sign({ sub: USER_ID, role: 'ADMIN' }, 'a-different-secret-that-is-also-32-characters', {
      expiresIn: '15m',
      issuer: 'task-team-api',
      audience: 'task-team-client',
    });

    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(401);
    expect(response.body.message).toBe('Invalid authentication token.');
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('rejects a malformed token string', async () => {
    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer not.a.jwt');

    expect(response.status).toBe(401);
    expect(response.body.message).toBe('Invalid authentication token.');
  });

  it('rejects an expired token', async () => {
    const token = signToken(makeUser(), { expiresIn: '-1s' });

    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      success: false,
      message: 'Your session has expired. Please sign in again.',
      errors: [],
    });
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('rejects a token whose user no longer exists', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    const token = signToken(makeUser());

    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  it('rejects an inactive user even with a valid token', async () => {
    prisma.user.findUnique.mockResolvedValue(makeUser({ isActive: false }));
    const token = signToken(makeUser());

    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      success: false,
      message: 'This account is inactive. Contact an administrator.',
      errors: [],
    });
  });
});
