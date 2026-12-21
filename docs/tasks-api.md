# Tasks API

This document describes the task management endpoints: validation, role and field permissions, task assignment rules, request and response examples, query parameters, and error responses.

> Scope: this phase covers task APIs only. Dashboard APIs and frontend task pages are not built yet.

## Endpoints

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/projects/:projectId/tasks` | `ADMIN`, or the manager of the project | Create a task |
| `GET` | `/api/projects/:projectId/tasks` | Any active user with project view access | List tasks with pagination, search, filter and sort |
| `GET` | `/api/tasks/:id` | Any active user with project view access | Task details with project, creator and assignee |
| `PATCH` | `/api/tasks/:id` | `ADMIN`, project manager, or assigned `TEAM_MEMBER` (status only) | Update a task |
| `DELETE` | `/api/tasks/:id` | `ADMIN`, or the manager of the project | Delete a task |
| `PATCH` | `/api/tasks/:id/assignee` | `ADMIN`, or the manager of the project | Assign, reassign or unassign a task |

All routes require authentication and an active account.

```
Authorization: Bearer <token>
```

Responses use the same shape as the rest of the API.

Success:

```json
{
  "success": true,
  "message": "Human-readable message",
  "data": {}
}
```

Error:

```json
{
  "success": false,
  "message": "Meaningful error message",
  "errors": []
}
```

Validation errors put one item per problem in `errors`: `{ "path": "title", "message": "..." }`.

### Task field names

The API uses `assignedToId` in requests, query parameters and responses. In the database schema this is the column `tasks.assignee_id` (`assigneeId` in Prisma). The API maps between the two names in the service and serializer.

## Role Permission Matrix

"Project manager" means the user whose ID is stored in `project.managerId`. "Member" means the user has a row in `project_members` for the task's project.

| Action | `ADMIN` | `MANAGER` (project manager) | `MANAGER` (project member, not manager) | `MANAGER` (unrelated) | `TEAM_MEMBER` (member, assigned) | `TEAM_MEMBER` (member, not assigned) | `TEAM_MEMBER` (non-member) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Create task | Any project | Yes | No (`403`) | No (`403`) | No (`403`) | No (`403`) | No (`403`) |
| List tasks | Any project | Yes | Yes | `404` | Yes | Yes | `404` |
| View task details | Any task | Yes | Yes | `404` | Yes | Yes | `404` |
| Update task | Any task, any field | Yes, any field | No (`403`) | No (`403`) | Status only | No (`403`) | No (`403`) |
| Delete task | Any task | Yes | No (`403`) | No (`403`) | No (`403`) | No (`403`) | No (`403`) |
| Assign or unassign task | Any task | Yes | No (`403`) | No (`403`) | No (`403`) | No (`403`) | No (`403`) |

Notes:

- Authorization uses the user role and active status from the database on every request (see `docs/authentication.md`).
- Project access rules live in `server/src/services/projectAccess.js`. Task access rules live in `server/src/services/taskAccess.js` and reuse the project helper.
- `404` for task details hides whether a task exists from users who cannot view its project.
- A manager who is only a project member can view tasks but cannot create, update, delete or assign them.

## Field-Level Update Permissions

| Field | `ADMIN` | Project manager | Assigned `TEAM_MEMBER` |
| --- | --- | --- | --- |
| `title` | Yes | Yes | No (`403`) |
| `description` | Yes | Yes | No (`403`) |
| `status` | Yes | Yes | Yes |
| `priority` | Yes | Yes | No (`403`) |
| `dueDate` | Yes | Yes | No (`403`) |
| `assignedToId` | Yes | Yes | No (`403`) |
| `projectId` (move) | Yes, to any existing project | Yes, only to a project they manage | No (`403`) |

If an assigned team member sends `status` together with any other field, the whole request is rejected with `403`. No partial update is applied.

## Status and Priority Values

- `status`: `TODO`, `IN_PROGRESS`, `COMPLETED`. Default on create: `TODO`.
- `priority`: `LOW`, `MEDIUM`, `HIGH`, `URGENT`. Default on create: `MEDIUM`.

When tasks are sorted by `status` or `priority`, the database orders by the enum declaration order shown above.

## Validation

Validators are in `server/src/validators/task.validator.js` and use Zod. Date validation is shared with projects in `server/src/validators/date.schema.js`.

| Field | Create | Update | Rules |
| --- | --- | --- | --- |
| `title` | Required | Optional | Text, trimmed, 1 to 200 characters. Empty or whitespace-only titles are rejected. |
| `description` | Optional | Optional | Text, trimmed, at most 2000 characters. `null` is allowed and clears the value. |
| `status` | Optional, default `TODO` | Optional | `TODO`, `IN_PROGRESS`, or `COMPLETED`. |
| `priority` | Optional, default `MEDIUM` | Optional | `LOW`, `MEDIUM`, `HIGH`, or `URGENT`. |
| `dueDate` | Optional | Optional | ISO date `YYYY-MM-DD` or ISO 8601 date-time with a zone. Invalid calendar dates such as `2026-02-30` are rejected. `null` clears the value. |
| `assignedToId` | Optional | Optional | Valid UUID or `null`. The user must exist, be active and belong to the task's project. |
| `projectId` | Not in body | Optional | Valid UUID. Moves the task to another project. The caller must be allowed to manage the target project. On create, the project comes from the URL. |

Validation rules:

- Unknown fields are rejected (`400`), for example `createdById`, `createdAt`, or `role`.
- The update body must contain at least one field. An empty body gets `400`.
- Query parameters are validated and typed. Unknown query parameters are rejected.
- `assignedToId: null` unassigns a task on create, update, or the assignee endpoint.
- A JSON body is limited to 1 MB by the Express JSON middleware.

## Create Task

`POST /api/projects/:projectId/tasks`

Access: `ADMIN` or the manager of the project. Team members and other managers get `403`. A missing project gets `404`.

Rules:

- The task creator is the signed-in user (`createdById` is set by the server).
- `status` defaults to `TODO` and `priority` defaults to `MEDIUM`.
- The assignee is optional. When `assignedToId` is sent:
  - Missing user: `404` with `User not found.`
  - Inactive user: `400` with `errors` path `assignedToId`.
  - User is not a member of the project: `400` with `errors` path `assignedToId`.

Request:

```json
{
  "title": "Build login page",
  "description": "Create the form and validation",
  "status": "TODO",
  "priority": "HIGH",
  "dueDate": "2027-01-10",
  "assignedToId": "11111111-1111-4111-8111-111111111111"
}
```

Response `201`:

```json
{
  "success": true,
  "message": "Task created successfully.",
  "data": {
    "task": {
      "id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      "title": "Build login page",
      "description": "Create the form and validation",
      "status": "TODO",
      "priority": "HIGH",
      "dueDate": "2027-01-10T00:00:00.000Z",
      "projectId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "assignedToId": "11111111-1111-4111-8111-111111111111",
      "createdById": "44444444-4444-4444-8444-444444444444",
      "createdAt": "2026-12-20T10:00:00.000Z",
      "updatedAt": "2026-12-20T10:00:00.000Z",
      "assignee": {
        "id": "11111111-1111-4111-8111-111111111111",
        "name": "Demo Member",
        "email": "member@example.com",
        "role": "TEAM_MEMBER",
        "isActive": true,
        "createdAt": "2026-12-20T10:00:00.000Z",
        "updatedAt": "2026-12-20T10:00:00.000Z"
      },
      "createdBy": {
        "id": "44444444-4444-4444-8444-444444444444",
        "name": "Manager User",
        "email": "manager@example.com",
        "role": "MANAGER",
        "isActive": true,
        "createdAt": "2026-12-20T10:00:00.000Z",
        "updatedAt": "2026-12-20T10:00:00.000Z"
      },
      "project": {
        "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "name": "Apollo Launch",
        "status": "ACTIVE",
        "managerId": "44444444-4444-4444-8444-444444444444"
      }
    }
  }
}
```

Errors: `400` validation, `401` authentication, `403` role or project access, `404` missing project or user.

## List Tasks

`GET /api/projects/:projectId/tasks`

Access: any active user with project view access:

- `ADMIN`: any project.
- `MANAGER`: projects they manage or belong to.
- `TEAM_MEMBER`: projects they belong to.
- Missing project or no access: `404` with `Project not found.`

Query parameters:

| Name | Type | Default | Rules |
| --- | --- | --- | --- |
| `page` | integer | `1` | At least 1 |
| `limit` | integer | `20` | 1 to 100 |
| `search` | text | – | Case-insensitive search in `title`, up to 200 characters |
| `status` | enum | – | `TODO`, `IN_PROGRESS`, or `COMPLETED` |
| `priority` | enum | – | `LOW`, `MEDIUM`, `HIGH`, or `URGENT` |
| `assignedToId` | UUID | – | Only tasks assigned to this user |
| `sortBy` | enum | `createdAt` | `createdAt`, `title`, `dueDate`, `priority`, or `status` |
| `sortOrder` | enum | `desc` | `asc` or `desc` |

Notes:

- Project scope, filters, search, sorting and pagination all run in the database query. The API does not load all tasks into memory.
- When several sort values are equal, results are ordered by `id` ascending, so pages stay stable.
- Tasks with no due date sort first in ascending order and last in descending order in PostgreSQL (default `NULL` ordering).
- The list and the total count run in one `Promise.all`.
- List rows include the safe assignee and creator user objects. `passwordHash` is never selected.

Example: `GET /api/projects/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/tasks?page=1&limit=10&search=login&status=TODO&priority=HIGH&assignedToId=11111111-1111-4111-8111-111111111111&sortBy=dueDate&sortOrder=asc`

Response `200`:

```json
{
  "success": true,
  "message": "Tasks retrieved successfully.",
  "data": {
    "tasks": [
      {
        "id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        "title": "Build login page",
        "description": "Create the form and validation",
        "status": "TODO",
        "priority": "HIGH",
        "dueDate": "2027-01-10T00:00:00.000Z",
        "projectId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "assignedToId": "11111111-1111-4111-8111-111111111111",
        "createdById": "44444444-4444-4444-8444-444444444444",
        "createdAt": "2026-12-20T10:00:00.000Z",
        "updatedAt": "2026-12-20T10:00:00.000Z",
        "assignee": {
          "id": "11111111-1111-4111-8111-111111111111",
          "name": "Demo Member",
          "email": "member@example.com",
          "role": "TEAM_MEMBER",
          "isActive": true,
          "createdAt": "2026-12-20T10:00:00.000Z",
          "updatedAt": "2026-12-20T10:00:00.000Z"
        },
        "createdBy": {
          "id": "44444444-4444-4444-8444-444444444444",
          "name": "Manager User",
          "email": "manager@example.com",
          "role": "MANAGER",
          "isActive": true,
          "createdAt": "2026-12-20T10:00:00.000Z",
          "updatedAt": "2026-12-20T10:00:00.000Z"
        }
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 10,
      "total": 1,
      "totalPages": 1
    }
  }
}
```

Errors: `400` invalid project UUID or query parameter, `401` authentication, `403` inactive account, `404` missing or inaccessible project.

## Task Details

`GET /api/tasks/:id`

Access: active user with view access to the task's project.

- Missing task: `404` with `Task not found.`
- Task in a project the user cannot view: `404` with `Task not found.` The API does not reveal that the task exists.

The response contains the task fields plus:

- `project`: safe summary with `id`, `name`, `status`, `managerId`.
- `assignee`: safe user object, or `null` when the task is unassigned.
- `createdBy`: safe user object.

Response `200`:

```json
{
  "success": true,
  "message": "Task retrieved successfully.",
  "data": {
    "task": {
      "id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      "title": "Build login page",
      "description": "Create the form and validation",
      "status": "TODO",
      "priority": "HIGH",
      "dueDate": "2027-01-10T00:00:00.000Z",
      "projectId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "assignedToId": "11111111-1111-4111-8111-111111111111",
      "createdById": "44444444-4444-4444-8444-444444444444",
      "createdAt": "2026-12-20T10:00:00.000Z",
      "updatedAt": "2026-12-20T10:00:00.000Z",
      "project": {
        "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "name": "Apollo Launch",
        "status": "ACTIVE",
        "managerId": "44444444-4444-4444-8444-444444444444"
      },
      "assignee": {
        "id": "11111111-1111-4111-8111-111111111111",
        "name": "Demo Member",
        "email": "member@example.com",
        "role": "TEAM_MEMBER",
        "isActive": true,
        "createdAt": "2026-12-20T10:00:00.000Z",
        "updatedAt": "2026-12-20T10:00:00.000Z"
      },
      "createdBy": {
        "id": "44444444-4444-4444-8444-444444444444",
        "name": "Manager User",
        "email": "manager@example.com",
        "role": "MANAGER",
        "isActive": true,
        "createdAt": "2026-12-20T10:00:00.000Z",
        "updatedAt": "2026-12-20T10:00:00.000Z"
      }
    }
  }
}
```

Errors: `400` invalid task UUID, `401` authentication, `403` inactive account, `404` missing or inaccessible task.

## Update Task

`PATCH /api/tasks/:id`

Access and field rules:

- `ADMIN`: any task, any field.
- Project manager: any field for tasks in projects they manage.
- Assigned `TEAM_MEMBER`: `status` only. Any other field gets `403` with `Team members can only update the status of a task assigned to them.`
- Team member who is not assigned, or a manager who does not manage the project: `403`.
- Missing task: `404`.

Additional rules:

- Moving a task with `projectId` requires management access to the target project. The target project must exist. A manager cannot move a task to a project they do not manage (`403`).
- When `assignedToId` is sent or the project changes, the final assignee must exist (`404`), be active (`400`) and be a member of the final project (`400`).
- A database foreign key conflict (`P2003`) returns `409`. A deleted task (`P2025`) returns `404`.

Request:

```json
{
  "title": "Build login page and tests",
  "priority": "URGENT",
  "status": "IN_PROGRESS",
  "dueDate": "2027-01-15",
  "assignedToId": "66666666-6666-4666-8666-666666666666"
}
```

Assigned team member request:

```json
{
  "status": "COMPLETED"
}
```

Response `200`: same shape as Task Details with the updated task.

Errors: `400` validation, missing or inactive user, or non-member assignee; `401` authentication; `403` role, project access, or restricted field; `404` missing task, project or user; `409` related record conflict.

## Delete Task

`DELETE /api/tasks/:id`

Access: `ADMIN`, or the manager of the task's project. Team members and other managers get `403`. Missing task: `404`. Invalid UUID: `400`.

Only the task row is deleted. No other data is removed. `project_members` rows are not affected.

Response `200`:

```json
{
  "success": true,
  "message": "Task deleted successfully.",
  "data": {
    "id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
  }
}
```

Errors: `400` invalid task UUID, `401`, `403` forbidden, `404` missing task.

## Task Assignment

`PATCH /api/tasks/:id/assignee`

Access: `ADMIN`, or the manager of the task's project. Team members and other managers get `403`.

### Design decision: separate assignee endpoint

`PATCH /api/tasks/:id` already accepts `assignedToId`, so assignment could be done there. The assignee endpoint is still provided because:

- Assignment is a common single action. The endpoint makes the body small and the intent clear.
- It lets the UI assign or unassign a task without sending a general task update.
- It has its own strict validator: `assignedToId` is required, and `null` unassigns.
- It shares the same authorization helper and the same assignee checks as the general update, so there is no duplicate authorization logic. Only the controller and route are separate.

Both endpoints apply the same rules. Updates to other task fields still go through `PATCH /api/tasks/:id`.

Request to assign or reassign:

```json
{
  "assignedToId": "11111111-1111-4111-8111-111111111111"
}
```

Request to unassign:

```json
{
  "assignedToId": null
}
```

Rules:

- The user must exist (`404` with `User not found.`).
- The user must be active (`400`, path `assignedToId`).
- The user must be a member of the task's project (`400`, path `assignedToId`).
- `assignedToId: null` removes the assignee. No user checks are needed.

Response `200`:

```json
{
  "success": true,
  "message": "Task assignee updated successfully.",
  "data": {
    "task": {
      "id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      "title": "Build login page",
      "description": "Create the form and validation",
      "status": "TODO",
      "priority": "HIGH",
      "dueDate": "2027-01-10T00:00:00.000Z",
      "projectId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "assignedToId": "11111111-1111-4111-8111-111111111111",
      "createdById": "44444444-4444-4444-8444-444444444444",
      "createdAt": "2026-12-20T10:00:00.000Z",
      "updatedAt": "2026-12-20T12:00:00.000Z",
      "assignee": {
        "id": "11111111-1111-4111-8111-111111111111",
        "name": "Demo Member",
        "email": "member@example.com",
        "role": "TEAM_MEMBER",
        "isActive": true,
        "createdAt": "2026-12-20T10:00:00.000Z",
        "updatedAt": "2026-12-20T10:00:00.000Z"
      },
      "createdBy": {
        "id": "44444444-4444-4444-8444-444444444444",
        "name": "Manager User",
        "email": "manager@example.com",
        "role": "MANAGER",
        "isActive": true,
        "createdAt": "2026-12-20T10:00:00.000Z",
        "updatedAt": "2026-12-20T10:00:00.000Z"
      },
      "project": {
        "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "name": "Apollo Launch",
        "status": "ACTIVE",
        "managerId": "44444444-4444-4444-8444-444444444444"
      }
    }
  }
}
```

Errors:

| Situation | Status | Message |
| --- | --- | --- |
| Invalid task UUID, invalid or missing `assignedToId`, unknown body field | `400` | `Validation failed` + `errors` |
| Assignee is inactive | `400` | `Validation failed`, path `assignedToId`, `Selected user is not active` |
| Assignee is not a project member | `400` | `Validation failed`, path `assignedToId`, `Selected user is not a project member` |
| Not admin, project manager, or route role not allowed | `403` | `You do not have permission to access this resource.` |
| Missing task | `404` | `Task not found.` |
| Assignee does not exist | `404` | `User not found.` |

## Error Responses

| Status | Message | When |
| --- | --- | --- |
| `400` | `Validation failed` | Zod checks failed. The `errors` array lists each field problem. |
| `400` | `Validation failed` | Assignee is inactive or not a project member. Path `assignedToId`. |
| `401` | Token messages from `docs/authentication.md` | Token missing, malformed, expired, invalid, or the user no longer exists. |
| `403` | `This account is inactive. Contact an administrator.` | Inactive account. |
| `403` | `You do not have permission to access this resource.` | Role or project role not allowed. |
| `403` | `Team members can only update the status of a task assigned to them.` | Team member sent a restricted field in a task update. |
| `404` | `Task not found.` | Task is missing, or the user cannot view its project. |
| `404` | `Project not found.` | Project is missing, or the user has no access to it. |
| `404` | `User not found.` | Assignee does not exist. |
| `409` | `This operation conflicts with a related record.` | A foreign key conflict (`P2003`) during a task update. |
| `500` | `Internal server error` | Unexpected error. Details are logged on the server only. |

## Data and Query Notes

- No Prisma schema changes were needed for the task APIs. The existing `Task` model and its relations are used.
- The API maps `assignedToId` to the database column `assignee_id`.
- No `passwordHash` is selected for assignee or creator relations (`SAFE_USER_SELECT`). Responses also pass user objects through `toSafeUser`.
- Task list queries use indexes on `tasks.project_id`, `tasks.assignee_id`, `tasks.status` and `tasks.priority`.
- Task updates and deletes are single-row writes, so they do not need a transaction. No related record is changed with them.
- Removing a project member does not clear that user's task assignments. The task list and assignment checks still work. Reassign or unassign those tasks when needed.

## Testing

Database-independent tests (Prisma is mocked with `vi.mock`):

- `server/tests/tasks.test.js` covers create, list, details, update, delete, and assignment. It checks validation, role permissions, field-level update rules, project access, assignee checks (missing, inactive, non-member), missing records, invalid UUIDs, pagination, search, status/priority/assignee filters, sorting, safe user responses, task moves, and unassignment.

Requires a running PostgreSQL instance (not yet covered by automated tests):

- Applying the schema migration and checking real enum values, UUID columns and foreign keys.
- Real `assignee_id` foreign key behavior when a user is deleted (`SetNull`) or a project is deleted (`Restrict`).
- Real case-insensitive title search, enum-order sorting for `status` and `priority`, and `dueDate` sorting with `NULL` values.
- Real `tasks.project_id`, `tasks.assignee_id`, `tasks.status` and `tasks.priority` index usage.
- Concurrent requests: task delete during update, project move while a project is deleted, and project member removal after assignment.
- Concurrent duplicate-free behavior is not a concern for tasks: the `Task` model has no unique constraints besides the primary key.

Manual check flow after PostgreSQL is available:

1. Run `npm run prisma:migrate -- --name init`.
2. Create users and a project with members (see `docs/projects-api.md`). Set roles directly in the database as needed.
3. Log in as each role and call the endpoints in this document with the token.
