import { apiClient } from '../lib/api.js';

/**
 * Calls GET /api/users. This endpoint is for ADMIN users only.
 * @returns {Promise<{users: object[], pagination: object}>}
 */
export async function listUsers(params = {}) {
  const response = await apiClient.get('/users', { params });
  return response.data.data;
}
