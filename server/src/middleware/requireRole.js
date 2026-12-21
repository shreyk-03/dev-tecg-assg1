import { AppError } from '../utils/AppError.js';

/**
 * Allows the request only when req.user.role is one of the given roles.
 * Use after authenticate and requireActiveUser.
 * req.user.role comes from the database, so the check cannot be bypassed by
 * changing frontend state or token claims.
 *
 * Example: router.use(authenticate, requireActiveUser, requireRole('ADMIN'));
 */
export function requireRole(...allowedRoles) {
  const roles = allowedRoles.flat();

  if (roles.length === 0) {
    throw new Error('requireRole needs at least one role.');
  }

  return (req, res, next) => {
    if (!req.user) {
      next(new AppError('Authentication required.', 401, 'UNAUTHENTICATED'));
      return;
    }

    if (!roles.includes(req.user.role)) {
      next(new AppError('You do not have permission to access this resource.', 403, 'FORBIDDEN'));
      return;
    }

    next();
  };
}
