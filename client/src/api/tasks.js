import { apiClient } from '../lib/api.js';

/**
 * Task API calls. Response shapes follow docs/tasks-api.md.
 */

/** GET /api/projects/:projectId/tasks -> { tasks, pagination } */
export async function listTasks(projectId, params = {}) {
  const response = await apiClient.get(`/projects/${projectId}/tasks`, { params });
  return response.data.data;
}

/** GET /api/tasks/:id -> task */
export async function getTask(id) {
  const response = await apiClient.get(`/tasks/${id}`);
  return response.data.data.task;
}

/** POST /api/projects/:projectId/tasks -> task */
export async function createTask(projectId, payload) {
  const response = await apiClient.post(`/projects/${projectId}/tasks`, payload);
  return response.data.data.task;
}

/** PATCH /api/tasks/:id -> task */
export async function updateTask(id, payload) {
  const response = await apiClient.patch(`/tasks/${id}`, payload);
  return response.data.data.task;
}

/** PATCH /api/tasks/:id/assignee -> task. Send null to unassign. */
export async function updateTaskAssignee(id, assignedToId) {
  const response = await apiClient.patch(`/tasks/${id}/assignee`, { assignedToId });
  return response.data.data.task;
}

/** DELETE /api/tasks/:id -> { id } */
export async function deleteTask(id) {
  const response = await apiClient.delete(`/tasks/${id}`);
  return response.data.data;
}
