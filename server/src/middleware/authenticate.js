import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { toSafeUser } from '../utils/serializers.js';
import { verifyAccessToken } from '../utils/token.js';

/**
 * Verifies the Bearer token and loads the current user from the database.
 *
 * - Missing, malformed, expired or invalid tokens get 401.
 * - The user's role and active status are read from the database, not from the
 *   token, so role changes and deactivation take effect at once.
 * - req.user is set to the safe user object (no passwordHash).
 */
export async function authenticate(req, res, next) {
  const header = req.headers.authorization;

  if (!header || typeof header !== 'string') {
    throw new AppError('Authentication required. Provide a Bearer token.', 401, 'TOKEN_MISSING');
  }

  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
    throw new AppError(
      'Invalid authorization header. Use the format: Bearer <token>.',
      401,
      'TOKEN_MALFORMED',
    );
  }

  const { userId } = verifyAccessToken(parts[1]);

  const user = await prisma.user.findUnique({ where: { id: userId } });

  if (!user) {
    throw new AppError(
      'Authentication failed. The account no longer exists.',
      401,
      'USER_NOT_FOUND',
    );
  }

  // Current database values replace the token claims for authorization.
  req.user = toSafeUser(user);
  next();
}
