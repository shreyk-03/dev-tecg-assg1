# Projects API

This document describes the project management endpoints: validation, role permissions, request and response examples, membership rules, and error responses.

> Scope: this phase covers projects and project membership only. Task APIs and dashboard APIs are not built yet.

## Endpoints

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/projects` | `ADMIN`, `MANAGER` | Create a project |
| `GET` | `/api/projects` | Any active user (scoped by role) | List projects with pagination, search, filter and sort |
| `GET` | `/api/projects/:id` | Any active user with view access | Project details, members and task counts |
| `PATCH` | `/api/projects/:id` | `ADMIN`, or `MANAGER` who manages the project | Update project details |
| `DELETE` | `/api/projects/:id` | `ADMIN`, or `MANAGER` who manages the project | Delete a project |
| `GET` | `/api/projects/:id/members` | Any active user with view access | List project members |
| `POST` | `/api/projects/:id/members` | `ADMIN`, or project manager | Add a member |
| `DELETE` | `/api/projects/:id/members/:userId` | `ADMIN`, or project manager | Remove a member |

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

Validation errors put one item per problem in `errors`: `{ "path": "endDate", "message": "..." }`.

## Role Permission Matrix

"Project manager" means the user whose ID is stored in `project.managerId`. "Member" means the user has a row in `project_members` for the project.

| Action | `ADMIN` | `MANAGER` (project manager) | `MANAGER` (member, not manager) | `MANAGER` (unrelated) | `TEAM_MEMBER` (member) | `TEAM_MEMBER` (non-member) |
| --- | --- | --- | --- | --- | --- | --- |
| Create project | Yes, any active manager | Yes, self as manager | Yes, self as manager | Yes, self as manager | No (`403`) | No (`403`) |
| List projects | All projects | Projects they manage or belong to | Projects they belong to | Only projects they belong to | Projects they belong to | Projects they belong to |
| View project details | Any project | Yes | Yes | `404` | Yes | `404` |
| List members | Any project | Yes | Yes | `404` | Yes | `404` |
| Update project | Any project | Yes | No (`403`) | No (`403`) | No (`403`) | No (`403`) |
| Delete project | Any project | Yes | No (`403`) | No (`403`) | No (`403`) | No (`403`) |
| Add member | Any project | Yes | No (`403`) | No (`403`) | No (`403`) | No (`403`) |
| Remove member | Any project | Yes | No (`403`) | No (`403`) | No (`403`) | No (`403`) |
| Change manager | Yes, to any active user | No (`403`) | No (`403`) | No (`403`) | No (`403`) | No (`403`) |

Notes:

- Authorization uses the user role and active status from the database on every request (see `docs/authentication.md`).
- Project access rules live in one helper: `server/src/services/projectAccess.js`. Controllers and services do not repeat the rules.
- `404` for project details and the member list hides whether a project exists from users who cannot see it.
- `403` is used for write actions by a signed-in user whose role or project role is not allowed.

## Validation

Validators are in `server/src/validators/project.validator.js` and use Zod.

| Field | Create | Update | Rules |
| --- | --- | --- | --- |
| `name` | Required | Optional | Text, trimmed, 2 to 150 characters. Empty or whitespace-only names are rejected. |
| `description` | Optional | Optional | Text, trimmed, at most 2000 characters. `null` is allowed and clears the value. |
| `status` | Optional, default `PLANNING` | Optional | One of `PLANNING`, `ACTIVE`, `COMPLETED`, `ON_HOLD`. |
| `startDate` | Optional | Optional | ISO date `YYYY-MM-DD` or ISO 8601 date-time with a zone. `null` is allowed. |
| `endDate` | Optional | Optional | Same format as `startDate`. `null` is allowed. Must not be earlier than `startDate`. |
| `managerId` | Optional | Optional | Valid UUID. Rules depend on role (see below). |

Validation rules:

- Unknown fields are rejected (`400`), for example `ownerId`, `createdAt`, or `role`.
- Invalid calendar dates such as `2026-02-30` are rejected.
- `endDate` earlier than `startDate` is rejected (`400`, `errors` path `endDate`). On update this check also uses stored dates, so sending only a new `endDate` is still checked against the stored `startDate`.
- The update body must contain at least one field. An empty body gets `400`.
- `description` and dates accept `null` to clear a stored value.
- Query parameters are validated and typed. Unknown query parameters are rejected.
- A JSON body is limited to 1 MB by the Express JSON middleware.

## Create Project

`POST /api/projects`

Access: `ADMIN` or `MANAGER` with an active account.

### Manager assignment rules

- `ADMIN`: may send `managerId` of any active user. When `managerId` is omitted, the admin becomes the manager.
- `MANAGER`: the manager is always the signed-in manager. Sending `managerId` with their own ID is accepted. Sending another user's ID returns `403` (`Managers cannot create projects for another manager.`).
- `TEAM_MEMBER`: `403`.
- The selected manager must exist and be active. Otherwise the API returns `400` with `errors` path `managerId`.
- The manager is added to `project_members` in the same transaction as the project. The response `201` is returned only after both records are written.

Request:

```json
{
  "name": "Apollo Launch",
  "description": "Website relaunch project",
  "status": "ACTIVE",
  "startDate": "2026-12-01",
  "endDate": "2027-01-15",
  "managerId": "44444444-4444-4444-8444-444444444444"
}
```

Response `201`:

```json
{
  "success": true,
  "message": "Project created successfully.",
  "data": {
    "project": {
      "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "name": "Apollo Launch",
      "description": "Website relaunch project",
      "status": "ACTIVE",
      "startDate": "2026-12-01T00:00:00.000Z",
      "endDate": "2027-01-15T00:00:00.000Z",
      "managerId": "44444444-4444-4444-8444-444444444444",
      "createdAt": "2026-12-20T10:00:00.000Z",
      "updatedAt": "2026-12-20T10:00:00.000Z",
      "manager": {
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

Errors: `400` validation, `401` authentication, `403` role or manager override, `400` manager not found or inactive.

## List Projects

`GET /api/projects`

Access: any active user. The list is scoped by role:

- `ADMIN`: all projects.
- `MANAGER`: projects where `managerId` is their ID or where they have a membership row.
- `TEAM_MEMBER`: projects where they have a membership row.
- Other users' projects are never returned. The scope filter is part of the database query, so the API does not load unrelated projects.

Query parameters:

| Name | Type | Default | Rules |
| --- | --- | --- | --- |
| `page` | integer | `1` | At least 1 |
| `limit` | integer | `20` | 1 to 100 |
| `search` | text | – | Case-insensitive search in `name`, up to 150 characters. Empty text is ignored. |
| `status` | enum | – | `PLANNING`, `ACTIVE`, `COMPLETED`, or `ON_HOLD` |
| `sortBy` | enum | `createdAt` | `createdAt`, `name`, `status`, or `endDate` |
| `sortOrder` | enum | `desc` | `asc` or `desc` |

Notes:

- When several sort values are equal, results are ordered by `id` ascending, so pages stay stable.
- The list query loads only project fields and the manager's safe fields (`id`, `name`, `email`, `role`, `isActive`, `createdAt`, `updatedAt`). `passwordHash` is never selected.
- The list and the total count run in one `Promise.all`.

Example: `GET /api/projects?page=1&limit=10&search=apollo&status=ACTIVE&sortBy=endDate&sortOrder=asc`

Response `200`:

```json
{
  "success": true,
  "message": "Projects retrieved successfully.",
  "data": {
    "projects": [
      {
        "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "name": "Apollo Launch",
        "description": "Website relaunch project",
        "status": "ACTIVE",
        "startDate": "2026-12-01T00:00:00.000Z",
        "endDate": "2027-01-15T00:00:00.000Z",
        "managerId": "44444444-4444-4444-8444-444444444444",
        "createdAt": "2026-12-20T10:00:00.000Z",
        "updatedAt": "2026-12-20T10:00:00.000Z",
        "manager": {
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

Errors: `400` invalid query parameter, `401` authentication, `403` inactive account or unknown role scope.

## Project Details

`GET /api/projects/:id`

Access: active user with view access:

- `ADMIN`: any project.
- `MANAGER`: projects they manage or belong to.
- `TEAM_MEMBER`: projects they belong to.
- Missing project or no access: `404` with `Project not found.` The API does not reveal that the project exists.

The response contains:

- Project fields and the safe manager object.
- `members`: each member has `id`, `projectId`, `userId`, `joinedAt`, and a safe `user` object. Ordered by `joinedAt` ascending.
- `taskCounts`: task totals grouped by status, plus `total`. All three statuses are always present, with `0` when there are no tasks in that status.

The API checks access with a small query first and loads details and task counts in parallel after access is confirmed. The task counts use `groupBy` on `tasks.status`, so tasks are not loaded into memory.

Response `200`:

```json
{
  "success": true,
  "message": "Project retrieved successfully.",
  "data": {
    "project": {
      "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "name": "Apollo Launch",
      "description": "Website relaunch project",
      "status": "ACTIVE",
      "startDate": "2026-12-01T00:00:00.000Z",
      "endDate": "2027-01-15T00:00:00.000Z",
      "managerId": "44444444-4444-4444-8444-444444444444",
      "createdAt": "2026-12-20T10:00:00.000Z",
      "updatedAt": "2026-12-20T10:00:00.000Z",
      "manager": {
        "id": "44444444-4444-4444-8444-444444444444",
        "name": "Manager User",
        "email": "manager@example.com",
        "role": "MANAGER",
        "isActive": true,
        "createdAt": "2026-12-20T10:00:00.000Z",
        "updatedAt": "2026-12-20T10:00:00.000Z"
      },
      "members": [
        {
          "id": "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          "projectId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          "userId": "11111111-1111-4111-8111-111111111111",
          "joinedAt": "2026-12-20T10:05:00.000Z",
          "user": {
            "id": "11111111-1111-4111-8111-111111111111",
            "name": "Demo Member",
            "email": "member@example.com",
            "role": "TEAM_MEMBER",
            "isActive": true,
            "createdAt": "2026-12-20T10:00:00.000Z",
            "updatedAt": "2026-12-20T10:00:00.000Z"
          }
        }
      ]
    },
    "taskCounts": {
      "TODO": 2,
      "IN_PROGRESS": 1,
      "COMPLETED": 3,
      "total": 6
    }
  }
}
```

Errors: `400` invalid project UUID, `401` authentication, `403` inactive account, `404` missing or inaccessible project.

## Update Project

`PATCH /api/projects/:id`

Access:

- `ADMIN`: any project.
- `MANAGER`: only projects they manage.
- `TEAM_MEMBER`, or a manager who does not manage the project: `403`.

Request body: any subset of `name`, `description`, `status`, `startDate`, `endDate`, `managerId`. At least one field is required. Unknown fields get `400`.

Rules:

- `ADMIN` can change `managerId` to another active user. The new manager is checked (exists and active) and added to `project_members` with an upsert in the same transaction as the project update. The previous manager stays a member.
- `MANAGER` cannot change `managerId` to another user (`403`: `Managers cannot change the project manager.`). Sending their own ID is accepted as no change.
- If only one date is sent, the date range is checked against the stored value. An invalid range gets `400` with `errors` path `endDate`.
- Missing project: `404`. Unrelated manager or team member: `403`.

Request:

```json
{
  "name": "Apollo Launch Phase 2",
  "status": "ON_HOLD",
  "endDate": "2027-02-01"
}
```

Response `200`:

```json
{
  "success": true,
  "message": "Project updated successfully.",
  "data": {
    "project": {
      "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "name": "Apollo Launch Phase 2",
      "description": "Website relaunch project",
      "status": "ON_HOLD",
      "startDate": "2026-12-01T00:00:00.000Z",
      "endDate": "2027-02-01T00:00:00.000Z",
      "managerId": "44444444-4444-4444-8444-444444444444",
      "createdAt": "2026-12-20T10:00:00.000Z",
      "updatedAt": "2026-12-20T12:00:00.000Z",
      "manager": {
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

Errors: `400` validation or invalid date range, `401`, `403` forbidden or manager ownership transfer, `404` missing project.

## Delete Project

`DELETE /api/projects/:id`

Access:

- `ADMIN`: any project.
- `MANAGER`: only projects they manage.
- `TEAM_MEMBER` or another manager: `403`.

Database rules:

- `project_members` rows are removed by the database through `onDelete: Cascade` on the project foreign key.
- `tasks` block deletion through `onDelete: Restrict` on `tasks.project_id`. The API never bypasses this constraint.
- The service checks the task count first. When tasks exist, the API returns `409` before deletion. A foreign key error (`P2003`) from a concurrent change is also mapped to `409` with the same message.

Response `200`:

```json
{
  "success": true,
  "message": "Project deleted successfully.",
  "data": {
    "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
  }
}
```

Conflict response `409`:

```json
{
  "success": false,
  "message": "Cannot delete a project that still has tasks. Delete or move the tasks first.",
  "errors": []
}
```

Errors: `400` invalid project UUID, `401`, `403` forbidden, `404` missing project, `409` project has tasks or related records.

## Project Members

### Membership rules

- Every project has one manager (`projects.manager_id`), and the manager is always a member. Project creation adds the manager to `project_members` in the same transaction.
- `ADMIN` and the project manager can add or remove members. Other users get `403`.
- Any user who can view the project can read the member list.
- Only active users can be added. Inactive or missing users are rejected.
- A user can join a project once. The unique constraint on `(project_id, user_id)` backs this rule. A duplicate add gets `409`.
- The project manager cannot be removed from project membership. This keeps the manager on the team and keeps task assignment consistent. The API returns `409` for the project manager even when an admin sends the request.
- Membership responses use safe user objects only. `passwordHash` is never included.

### `GET /api/projects/:id/members`

Access: active user with view access. Missing or inaccessible project: `404`. Invalid project UUID: `400`.

Response `200`:

```json
{
  "success": true,
  "message": "Project members retrieved successfully.",
  "data": {
    "members": [
      {
        "id": "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        "projectId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "userId": "11111111-1111-4111-8111-111111111111",
        "joinedAt": "2026-12-20T10:05:00.000Z",
        "user": {
          "id": "11111111-1111-4111-8111-111111111111",
          "name": "Demo Member",
          "email": "member@example.com",
          "role": "TEAM_MEMBER",
          "isActive": true,
          "createdAt": "2026-12-20T10:00:00.000Z",
          "updatedAt": "2026-12-20T10:00:00.000Z"
        }
      }
    ]
  }
}
```

### `POST /api/projects/:id/members`

Access: `ADMIN` or project manager. Team members and other managers get `403`.

Request body (strict: only `userId` is allowed):

```json
{
  "userId": "11111111-1111-4111-8111-111111111111"
}
```

Response `201`:

```json
{
  "success": true,
  "message": "Project member added successfully.",
  "data": {
    "member": {
      "id": "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      "projectId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "userId": "11111111-1111-4111-8111-111111111111",
      "joinedAt": "2026-12-20T10:05:00.000Z",
      "user": {
        "id": "11111111-1111-4111-8111-111111111111",
        "name": "Demo Member",
        "email": "member@example.com",
        "role": "TEAM_MEMBER",
        "isActive": true,
        "createdAt": "2026-12-20T10:00:00.000Z",
        "updatedAt": "2026-12-20T10:00:00.000Z"
      }
    }
  }
}
```

Errors:

| Situation | Status | Message |
| --- | --- | --- |
| Invalid project or user UUID, unknown body field | `400` | `Validation failed` + `errors` |
| Target user is inactive | `400` | `Validation failed`, path `userId`, `Selected user is not active` |
| Missing project | `404` | `Project not found.` |
| Target user does not exist | `404` | `User not found.` |
| Duplicate membership | `409` | `This user is already a project member.` |
| Not admin or project manager | `403` | `You do not have permission to access this resource.` |

### `DELETE /api/projects/:id/members/:userId`

Access: `ADMIN` or project manager.

Response `200`:

```json
{
  "success": true,
  "message": "Project member removed successfully.",
  "data": {
    "userId": "11111111-1111-4111-8111-111111111111"
  }
}
```

Errors:

| Situation | Status | Message |
| --- | --- | --- |
| Invalid project or user UUID | `400` | `Validation failed` + `errors` |
| Missing project | `404` | `Project not found.` |
| Membership does not exist | `404` | `Project member not found.` |
| Target user is the project manager | `409` | `The project manager cannot be removed from the project.` |
| Not admin or project manager | `403` | `You do not have permission to access this resource.` |

## Error Responses

| Status | Message | When |
| --- | --- | --- |
| `400` | `Validation failed` | Zod checks failed. The `errors` array lists each field problem. |
| `400` | `Validation failed` | Selected manager is missing or inactive, the user to add is inactive, or the merged date range is invalid. |
| `401` | Token messages from `docs/authentication.md` | Token missing, malformed, expired, invalid, or the user no longer exists. |
| `403` | `This account is inactive. Contact an administrator.` | Inactive account. |
| `403` | `You do not have permission to access this resource.` | Role or project role not allowed. |
| `403` | `Managers cannot create projects for another manager.` | Manager sent another user's `managerId` on create. |
| `403` | `Managers cannot change the project manager.` | Manager tried to transfer ownership. |
| `404` | `Project not found.` | Project is missing, or the user has no view access. |
| `404` | `User not found.` | User to add to the project does not exist. |
| `404` | `Project member not found.` | Membership row does not exist. |
| `409` | `This user is already a project member.` | Duplicate membership (pre-check or `P2002` race). |
| `409` | `The project manager cannot be removed from the project.` | Remove request targets the project manager. |
| `409` | `Cannot delete a project that still has tasks. Delete or move the tasks first.` | Task count is above zero, or the database rejects deletion with a foreign key error (`P2003`). |
| `409` | `This operation conflicts with a related record.` | Other Prisma foreign key errors (`P2003`). |
| `500` | `Internal server error` | Unexpected error. Details are logged on the server only. |

## Data and Query Notes

- New tables need the migration: run `npm run prisma:migrate -- --name init` with PostgreSQL available.
- Project list queries use indexes on `projects.manager_id` and `projects.status`. Membership checks use the unique index on `project_members(project_id, user_id)` and the index on `project_members.user_id`.
- One query per list request loads projects, one counts the total, and one `groupBy` query gets task counts for details.
- No `passwordHash` is selected for manager or member relations (`SAFE_USER_SELECT`). Responses also pass user objects through `toSafeUser`.
- Project delete does not delete tasks and does not bypass the database constraint. Projects with tasks must be handled before deletion.

## Testing

Database-independent tests (Prisma is mocked with `vi.mock`):

- `server/tests/projects.test.js` covers create, list, details, update, delete, and member endpoints. It checks validation, role permissions, ownership rules, manager transfer rules, duplicate membership, inactive users, missing records, invalid UUIDs, pagination, search, filter, sort, task counts, safe user responses, transactions, the manager-cannot-be-removed rule, and the task conflict on delete.

Requires a running PostgreSQL instance (not yet covered by automated tests):

- Applying the schema migration and checking real enum values, UUID columns, unique and foreign key constraints.
- Real project create transaction with the membership row.
- Real `groupBy` task counts on `tasks.status`.
- Real `onDelete: Restrict` behavior when deleting a project with tasks, and `onDelete: Cascade` for `project_members`.
- Real case-insensitive search, sorting with `NULL` end dates, and keyset behavior on large result sets.
- Concurrent requests: duplicate membership (`P2002`), project delete during an update or member add.

Manual check flow after PostgreSQL is available:

1. Run `npm run prisma:migrate -- --name init`.
2. Promote one user to `ADMIN` and set another user's role to `MANAGER` in the database (no role-change API exists yet).
3. Log in as each role and call the endpoints in this document with the token.
