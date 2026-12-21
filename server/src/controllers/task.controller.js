import {
  createTask as createTaskService,
  deleteTask as deleteTaskService,
  getTaskDetails,
  listTasks as fetchTasks,
  updateTask as updateTaskService,
  updateTaskAssignee as updateTaskAssigneeService,
} from '../services/task.service.js';

/** POST /api/projects/:projectId/tasks (ADMIN, MANAGER of the project) */
export async function createTask(req, res) {
  const { projectId } = req.validated.params;
  const task = await createTaskService(req.user, projectId, req.validated.body);

  res.status(201).json({
    success: true,
    message: 'Task created successfully.',
    data: { task },
  });
}

/** GET /api/projects/:projectId/tasks (any active user with project view access) */
export async function listTasks(req, res) {
  const { projectId } = req.validated.params;
  const result = await fetchTasks(req.user, projectId, req.validated.query);

  res.status(200).json({
    success: true,
    message: 'Tasks retrieved successfully.',
    data: result,
  });
}

/** GET /api/tasks/:id (any active user with project view access) */
export async function getTaskById(req, res) {
  const { id } = req.validated.params;
  const task = await getTaskDetails(req.user, id);

  res.status(200).json({
    success: true,
    message: 'Task retrieved successfully.',
    data: { task },
  });
}

/** PATCH /api/tasks/:id (ADMIN, project manager, or assigned TEAM_MEMBER for status) */
export async function updateTask(req, res) {
  const { id } = req.validated.params;
  const task = await updateTaskService(req.user, id, req.validated.body);

  res.status(200).json({
    success: true,
    message: 'Task updated successfully.',
    data: { task },
  });
}

/** DELETE /api/tasks/:id (ADMIN, or manager of the task's project) */
export async function deleteTask(req, res) {
  const { id } = req.validated.params;
  const result = await deleteTaskService(req.user, id);

  res.status(200).json({
    success: true,
    message: 'Task deleted successfully.',
    data: result,
  });
}

/** PATCH /api/tasks/:id/assignee (ADMIN, or manager of the task's project) */
export async function updateTaskAssignee(req, res) {
  const { id } = req.validated.params;
  const task = await updateTaskAssigneeService(req.user, id, req.validated.body);

  res.status(200).json({
    success: true,
    message: 'Task assignee updated successfully.',
    data: { task },
  });
}
