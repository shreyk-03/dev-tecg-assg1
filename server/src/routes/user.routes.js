import { Router } from 'express';
import { Role } from '@prisma/client';
import { getUserById, listUsers } from '../controllers/user.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireActiveUser } from '../middleware/requireActiveUser.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { listUsersQuerySchema, userIdParamSchema } from '../validators/user.validator.js';

const router = Router();

// Every route in this router requires an active ADMIN account.
router.use(authenticate, requireActiveUser, requireRole(Role.ADMIN));

router.get('/', validate(listUsersQuerySchema, 'query'), listUsers);
router.get('/:id', validate(userIdParamSchema, 'params'), getUserById);

export default router;
