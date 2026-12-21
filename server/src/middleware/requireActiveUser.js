import { AppError } from '../utils/AppError.js';

/**
 * Rejects requests from inactive accounts.
 * Use after authenticate. The active status comes from the database,
 * because authenticate reloads the user on every request.
 */
export function requireActiveUser(req, res, next) {
  if (!req.user) {
    next(new AppError('Authentication required.', 401, 'UNAUTHENTICATED'));
    return;
  }

  if (!req.user.isActive) {
    next(new AppError('This account is inactive. Contact an administrator.', 403, 'ACCOUNT_INACTIVE'));
    return;
  }

  next();
}
