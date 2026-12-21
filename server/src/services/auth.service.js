import { Role } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { toSafeUser } from '../utils/serializers.js';
import { signAccessToken } from '../utils/token.js';

// A real bcrypt hash of a random throwaway string. It is used only when the
// email is unknown, so both login failures take about the same time.
const DUMMY_PASSWORD_HASH =
  '$2b$12$q2TteUaGn0KouT6./8o4vuUfTNkLJAPOp2YBg7hnuynMF.QcfP4xe';

const DUPLICATE_EMAIL_MESSAGE = 'An account with this email already exists.';

/**
 * Registers a new user.
 * The role is always TEAM_MEMBER; public callers cannot choose a role.
 * Returns the safe user object (never passwordHash).
 */
export async function registerUser({ name, email, password }) {
  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    throw new AppError(DUPLICATE_EMAIL_MESSAGE, 409, 'EMAIL_TAKEN');
  }

  const passwordHash = await hashPassword(password);

  try {
    const user = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        role: Role.TEAM_MEMBER,
        isActive: true,
      },
    });
    return toSafeUser(user);
  } catch (error) {
    // Handles two requests with the same email arriving at the same time
    // (Prisma unique constraint error P2002).
    if (error?.code === 'P2002') {
      throw new AppError(DUPLICATE_EMAIL_MESSAGE, 409, 'EMAIL_TAKEN');
    }
    throw error;
  }
}

/**
 * Logs in a user with email and password.
 * Wrong email and wrong password give the same generic 401 error.
 * Inactive accounts are rejected with 403 and get no token.
 */
export async function loginUser({ email, password }) {
  const user = await prisma.user.findUnique({ where: { email } });

  const passwordMatches = await verifyPassword(
    password,
    user?.passwordHash ?? DUMMY_PASSWORD_HASH,
  );

  if (!user || !passwordMatches) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  if (!user.isActive) {
    throw new AppError(
      'This account is inactive. Contact an administrator.',
      403,
      'ACCOUNT_INACTIVE',
    );
  }

  const token = signAccessToken({ id: user.id, role: user.role });

  return {
    token,
    tokenType: 'Bearer',
    expiresIn: env.JWT_EXPIRES_IN,
    user: toSafeUser(user),
  };
}
