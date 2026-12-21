import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { toSafeUser } from '../utils/serializers.js';

/**
 * Lists users with offset pagination, newest first.
 * Returns safe user objects only.
 */
export async function listUsers({ page, limit }) {
  const skip = (page - 1) * limit;

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.user.count(),
  ]);

  return {
    users: users.map(toSafeUser),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Finds one user by ID. Throws 404 when the user does not exist.
 */
export async function getUserById(id) {
  const user = await prisma.user.findUnique({ where: { id } });

  if (!user) {
    throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
  }

  return toSafeUser(user);
}
