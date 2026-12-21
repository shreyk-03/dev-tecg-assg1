/**
 * Error with an HTTP status code, a machine-readable code and optional
 * field-level errors. Throw this from controllers/services for expected failures.
 */
export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'APP_ERROR', errors = []) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.errors = errors;
    this.isOperational = true;
  }
}
