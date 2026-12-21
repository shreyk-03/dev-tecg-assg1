import { getUserById as findUserById, listUsers as fetchUsers } from '../services/user.service.js';

/** GET /api/users (ADMIN only) */
export async function listUsers(req, res) {
  const { page, limit } = req.validated.query;
  const result = await fetchUsers({ page, limit });

  res.status(200).json({
    success: true,
    message: 'Users retrieved successfully.',
    data: result,
  });
}

/** GET /api/users/:id (ADMIN only) */
export async function getUserById(req, res) {
  const { id } = req.validated.params;
  const user = await findUserById(id);

  res.status(200).json({
    success: true,
    message: 'User retrieved successfully.',
    data: { user },
  });
}
