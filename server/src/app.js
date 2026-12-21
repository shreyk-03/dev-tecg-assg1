import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import apiRouter from './routes/index.js';
import { notFoundHandler } from './middleware/notFoundHandler.js';
import { errorHandler } from './middleware/errorHandler.js';

/**
 * Builds the Express application without starting a server.
 * Keeping this separate from server.js makes the app testable with Supertest.
 */
export function createApp() {
  const app = express();

  // Do not advertise the framework to clients.
  app.disable('x-powered-by');

  // Allow requests from the configured frontend origin only.
  app.use(
    cors({
      origin: env.CLIENT_URL,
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
