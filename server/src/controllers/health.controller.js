import { env } from '../config/env.js';

/**
 * GET /api/health
 * Confirms that the API process is running. It does not query the database.
 */
export function getHealth(req, res) {
  res.status(200).json({
    status: 'ok',
    message: 'Server is running',
    environment: env.NODE_ENV,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
}
