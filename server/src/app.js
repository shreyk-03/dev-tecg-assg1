import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import apiRouter from './routes/index.js';
import { notFoundHandler } from './middleware/notFoundHandler.js';
import { errorHandler } from './middleware/errorHandler.js';

/**
 * Some browsers treat localhost and 127.0.0.1 as different origins.
 * Allow the configured client origin and its loopback alias
 * (for example http://localhost:5173 and http://127.0.0.1:5173).
 */
function getAllowedOrigins(clientUrl) {
  const origins = new Set([clientUrl]);

  try {
    const url = new URL(clientUrl);
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
      const alias = new URL(clientUrl);
      alias.hostname = url.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
      origins.add(alias.origin);
    }
  } catch {
    // Keep the configured value only.
  }

  return origins;
}

/**
 * Builds the Express application without starting a server.
 * Keeping this separate from server.js makes the app testable with Supertest.
 */
export function createApp() {
  const allowedOrigins = getAllowedOrigins(env.CLIENT_URL);
  const app = express();

  // Do not advertise the framework to clients.
  app.disable('x-powered-by');

  // Allow requests from the configured frontend origin (and its loopback alias).
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow tools without an Origin header, such as curl and health checks.
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );

  // Parse JSON request bodies.
  app.use(express.json({ limit: '1mb' }));

  // API routes.
  app.use('/api', apiRouter);

  // 404 handler for unmatched routes, then the centralized error handler.
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
