import { apiClient } from '../lib/api.js';

/**
 * Project API calls. Response shapes follow docs/projects-api.md.
 */

/** GET /api/projects -> { projects, pagination } */
export async function listProjects(params = {}) {
  const response = await apiClient.get('/projects', { params });
  return response.data.data;
}

/** GET /api/projects/:id -> { project, taskCounts } */
export async function getProject(id) {
  const response = await apiClient.get(`/projects/${id}`);
  return response.data.data;
}

/** POST /api/projects -> project */
export async function createProject(payload) {
  const response = await apiClient.post('/projects', payload);
  return response.data.data.project;
}

/** PATCH /api/projects/:id -> project */
export async function updateProject(id, payload) {
  const response = await apiClient.patch(`/projects/${id}`, payload);
  return response.data.data.project;
}

/** DELETE /api/projects/:id -> { id } */
export async function deleteProject(id) {
  const response = await apiClient.delete(`/projects/${id}`);
  return response.data.data;
}

/** GET /api/projects/:id/members -> members */
export async function listProjectMembers(id) {
  const response = await apiClient.get(`/projects/${id}/members`);
  return response.data.data.members;
}

/** POST /api/projects/:id/members -> member */
export async function addProjectMember(id, userId) {
  const response = await apiClient.post(`/projects/${id}/members`, { userId });
  return response.data.data.member;
}

/** DELETE /api/projects/:id/members/:userId -> { userId } */
export async function removeProjectMember(id, userId) {
  const response = await apiClient.delete(`/projects/${id}/members/${userId}`);
  return response.data.data;
}
