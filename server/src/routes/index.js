import { Router } from 'express';
import authRoutes from './auth.routes.js';
import healthRoutes from './health.routes.js';
import projectRoutes from './project.routes.js';
import taskRoutes, { projectTaskRouter } from './task.routes.js';
import userRoutes from './user.routes.js';

/**
 * API router mounted at /api.
 * Add new feature routers here (projects, tasks, ...).
 */
const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
// Task routes under a project come first, so /projects does not handle them.
router.use('/projects/:projectId/tasks', projectTaskRouter);
router.use('/projects', projectRoutes);
router.use('/tasks', taskRoutes);

export default router;
