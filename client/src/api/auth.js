import { apiClient } from '../lib/api.js';

/**
 * Calls POST /api/auth/login.
 * @returns {Promise<{token: string, tokenType: string, expiresIn: string, user: object}>}
 */
export async function loginRequest({ email, password }) {
  const response = await apiClient.post('/auth/login', { email, password });
  return response.data.data;
}

/**
 * Calls POST /api/auth/register. The server always assigns TEAM_MEMBER.
 * @returns {Promise<object>} safe user
 */
export async function registerRequest({ name, email, password }) {
  const response = await apiClient.post('/auth/register', { name, email, password });
  return response.data.data.user;
}

/**
 * Calls GET /api/auth/me to validate the stored token.
 * @returns {Promise<object>} safe user
 */
export async function getCurrentUser() {
  const response = await apiClient.get('/auth/me');
  return response.data.data.user;
}
