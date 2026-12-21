import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import { AppError } from '../utils/AppError.js';

// Safe messages for known Prisma errors. Database internals never reach clients.
const PRISMA_ERROR_MAP = {
  P2000: { statusCode: 400, message: 'A value is too long for a database field.' },
  P2002: { statusCode: 409, message: 'A record with this unique value already exists.' },
  P2003: { statusCode: 409, message: 'This operation conflicts with a related record.' },
  P2025: { statusCode: 404, message: 'The requested record was not found.' },
};

/**
 * Centralized error handler. Must be the last middleware in the chain.
 * Every error leaves the API as JSON with the same shape:
 *   { success: false, message: string, errors: Array<{ path?: string, message: string }> }
 */
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  let statusCode = 500;
  let message = 'Internal server error';
  let errors = [];

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    message = err.message;
    errors = Array.isArray(err.errors) ? err.errors : [];
  } else if (err instanceof ZodError) {
    statusCode = 400;
    message = 'Validation failed';
    errors = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
  } else if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    // Thrown by express.json() for malformed JSON bodies.
    statusCode = 400;
    message = 'Invalid JSON payload';
  } else if (err?.type === 'entity.too.large') {
    // Thrown by express.json() when the body exceeds the size limit.
    statusCode = 413;
    message = 'Request body is too large.';
  } else if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const mapped = PRISMA_ERROR_MAP[err.code];
    if (mapped) {
      statusCode = mapped.statusCode;
      message = mapped.message;
    }
  }

  if (statusCode >= 500) {
    // Log the real error on the server only.
    console.error('[api-error]', err);
    // Never expose stack traces or database internals to clients.
    message = 'Internal server error';
  }

  res.status(statusCode).json({
    success: false,
    message,
    errors,
  });
}
