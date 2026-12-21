import { Router } from 'express';
import { Role } from '@prisma/client';
import {
  addProjectMember,
  createProject,
  deleteProject,
  getProjectById,
  listProjectMembers,
  listProjects,
  removeProjectMember,
  updateProject,
} from '../controllers/project.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireActiveUser } from '../middleware/requireActiveUser.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import {
  addProjectMemberSchema,
  createProjectSchema,
  listProjectsQuerySchema,
  projectIdParamSchema,
  projectMemberParamsSchema,
  updateProjectSchema,
} from '../validators/project.validator.js';

const router = Router();

// Every project route requires an active signed-in user.
router.use(authenticate, requireActiveUser);

const canWriteProjects = requireRole(Role.ADMIN, Role.MANAGER);

router
  .route('/')
  .get(validate(listProjectsQuerySchema, 'query'), listProjects)
  .post(canWriteProjects, validate(createProjectSchema, 'body'), createProject);

router
  .route('/:id/members')
  .get(validate(projectIdParamSchema, 'params'), listProjectMembers)
  .post(
    canWriteProjects,
    validate(projectIdParamSchema, 'params'),
    validate(addProjectMemberSchema, 'body'),
    addProjectMember,
  );

router.delete(
  '/:id/members/:userId',
  canWriteProjects,
  validate(projectMemberParamsSchema, 'params'),
  removeProjectMember,
);

router
  .route('/:id')
  .get(validate(projectIdParamSchema, 'params'), getProjectById)
  .patch(
    canWriteProjects,
    validate(projectIdParamSchema, 'params'),
    validate(updateProjectSchema, 'body'),
    updateProject,
  )
  .delete(canWriteProjects, validate(projectIdParamSchema, 'params'), deleteProject);

export default router;
