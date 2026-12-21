import { apiClient } from '../lib/api.js';

/**
 * Calls GET /api/health on the backend.
 * @returns {Promise<{status: string, message: string, timestamp: string, uptime: number, environment: string}>}
 */
export async function getHealth() {
  const response = await apiClient.get('/health');
  return response.data;
}
