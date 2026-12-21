import {
  addProjectMember as addProjectMemberService,
  createProject as createProjectService,
  deleteProject as deleteProjectService,
  getProjectDetails,
  listProjectMembers as fetchProjectMembers,
  listProjects as fetchProjects,
  removeProjectMember as removeProjectMemberService,
  updateProject as updateProjectService,
} from '../services/project.service.js';

/** POST /api/projects (ADMIN, MANAGER) */
export async function createProject(req, res) {
  const project = await createProjectService(req.user, req.validated.body);

  res.status(201).json({
    success: true,
    message: 'Project created successfully.',
    data: { project },
  });
}

/** GET /api/projects (any active user; scope depends on role) */
export async function listProjects(req, res) {
  const result = await fetchProjects(req.user, req.validated.query);

  res.status(200).json({
    success: true,
    message: 'Projects retrieved successfully.',
    data: result,
  });
}

/** GET /api/projects/:id (any active user with view access) */
export async function getProjectById(req, res) {
  const { id } = req.validated.params;
  const result = await getProjectDetails(req.user, id);

  res.status(200).json({
    success: true,
    message: 'Project retrieved successfully.',
    data: result,
  });
}

/** PATCH /api/projects/:id (ADMIN, or MANAGER who manages the project) */
export async function updateProject(req, res) {
  const { id } = req.validated.params;
  const project = await updateProjectService(req.user, id, req.validated.body);

  res.status(200).json({
    success: true,
    message: 'Project updated successfully.',
    data: { project },
  });
}

/** DELETE /api/projects/:id (ADMIN, or MANAGER who manages the project) */
export async function deleteProject(req, res) {
  const { id } = req.validated.params;
  const result = await deleteProjectService(req.user, id);

  res.status(200).json({
    success: true,
    message: 'Project deleted successfully.',
    data: result,
  });
}

/** GET /api/projects/:id/members (any active user with view access) */
export async function listProjectMembers(req, res) {
  const { id } = req.validated.params;
  const members = await fetchProjectMembers(req.user, id);

  res.status(200).json({
    success: true,
    message: 'Project members retrieved successfully.',
    data: { members },
  });
}

/** POST /api/projects/:id/members (ADMIN, or manager of the project) */
export async function addProjectMember(req, res) {
  const { id } = req.validated.params;
  const { userId } = req.validated.body;
  const member = await addProjectMemberService(req.user, id, { userId });

  res.status(201).json({
    success: true,
    message: 'Project member added successfully.',
    data: { member },
  });
}

/** DELETE /api/projects/:id/members/:userId (ADMIN, or manager of the project) */
export async function removeProjectMember(req, res) {
  const { id, userId } = req.validated.params;
  const result = await removeProjectMemberService(req.user, id, userId);

  res.status(200).json({
    success: true,
    message: 'Project member removed successfully.',
    data: result,
  });
}
