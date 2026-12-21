import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from './AppError.js';

const TOKEN_ISSUER = 'task-team-api';
const TOKEN_AUDIENCE = 'task-team-client';
const TOKEN_ALGORITHM = 'HS256';

/**
 * Signs an access token. The user ID goes in "sub" and the role in "role".
 * Secret and lifetime come from environment variables.
 */
export function signAccessToken({ id, role }) {
  return jwt.sign({ sub: id, role }, env.JWT_SECRET, {
    algorithm: TOKEN_ALGORITHM,
    expiresIn: env.JWT_EXPIRES_IN,
    issuer: TOKEN_ISSUER,
    audience: TOKEN_AUDIENCE,
  });
}

/**
 * Verifies signature, algorithm, issuer, audience and expiry.
 * Returns { userId, tokenRole } from the verified payload.
 * Throws AppError 401 for invalid or expired tokens.
 */
export function verifyAccessToken(token) {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, {
      algorithms: [TOKEN_ALGORITHM],
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    });

    if (
      typeof payload !== 'object' ||
      payload === null ||
      typeof payload.sub !== 'string' ||
      typeof payload.role !== 'string'
    ) {
      throw new AppError('Invalid authentication token.', 401, 'INVALID_TOKEN');
    }

    return { userId: payload.sub, tokenRole: payload.role };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (error instanceof jwt.TokenExpiredError) {
      throw new AppError('Your session has expired. Please sign in again.', 401, 'TOKEN_EXPIRED');
    }
    throw new AppError('Invalid authentication token.', 401, 'INVALID_TOKEN');
  }
}
