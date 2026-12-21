# Task & Team Collaboration Management System

A full-stack web application for managing projects, assigning tasks, tracking task progress, and using role-based dashboards. This repository contains the **project setup** (a working frontend shell, an Express API with health check, Prisma/PostgreSQL configuration and the development tooling), the **relational database schema** (User, Project, Task, ProjectMember), the **authentication and authorization foundation** (registration, login, JWT middleware, role-based access, admin user read endpoints), the **project management API** (project CRUD, search, pagination and membership management with role-based permissions), and the **task management API** (task CRUD, assignment, search, filters, sorting and field-level permissions), the **project management frontend** (project list, create, edit, delete, details and membership UI), the **task management frontend** (task list, search, filters, sorting, pagination, details, create, edit, status updates, assignment and deletion UI), the **My Tasks page** (tasks assigned to the signed-in user across accessible projects), and the **basic dashboard** (project and task summary cards and task sections).

> User management UI is **not** part of this phase. It will be added in a later phase.

## Tech Stack

**Frontend (`client/`)**

- React 19 + Vite 8
- JavaScript (JSX)
- Tailwind CSS v4 (through the official `@tailwindcss/vite` plugin)
- React Router DOM 7
- Axios (shared API client)
- Lucide React (icons)

**Backend (`server/`)**

- Node.js + Express 5 (ES modules)
- PostgreSQL + Prisma ORM 7 (with `@prisma/adapter-pg` driver adapter)
- JWT authentication (`jsonwebtoken`) and bcrypt password hashing
- Zod (environment and request validation)
- CORS, dotenv

**Testing**

- Vitest + Supertest (backend API tests)

## Project Structure

```
├── client/                  # React + Vite frontend
│   ├── src/
│   │   ├── api/             # API modules (health, auth, projects, users)
│   │   ├── components/      # Layout, Navbar, AppLayout, route guards, auth inputs, project UI pieces
│   │   ├── context/         # AuthContext provider and useAuth hook
│   │   ├── lib/             # Shared Axios client, token storage, validation
│   │   ├── pages/           # Home, Login, Register, Dashboard, Projects, project details and form, placeholders, NotFound
│   │   ├── App.jsx          # Routes (public, guest-only, protected)
│   │   ├── main.jsx         # Entry point + BrowserRouter + AuthProvider
│   │   └── index.css        # Tailwind import
│   ├── .env.example
│   ├── index.html
│   ├── vite.config.js
│   └── vitest.config.js     # Frontend test config (jsdom)
├── server/                  # Express API
│   ├── prisma/
│   │   └── schema.prisma
│   ├── src/
│   │   ├── config/          # env + prisma client
│   │   ├── controllers/     # health, auth, user, project, task controllers
│   │   ├── middleware/      # validate, authenticate, requireActiveUser, requireRole, 404, error handler
│   │   ├── routes/          # /api router + health, auth, user, project, task routes
│   │   ├── services/        # auth, user, project, task logic + projectAccess and taskAccess helpers
│   │   ├── validators/      # Zod request schemas
│   │   ├── utils/           # AppError, password, token, serializers
│   │   ├── app.js           # Express app (testable)
│   │   └── server.js        # HTTP server + graceful shutdown
│   ├── tests/               # Vitest + Supertest tests (API + schema)
│   ├── .env.example
│   ├── prisma.config.js
│   └── vitest.config.js
├── docs/
│   ├── setup.md             # Setup decisions
│   ├── database-design.md   # Models, relations, ER diagram, setup
│   ├── authentication.md    # Auth flows, API examples, security
│   ├── projects-api.md      # Project endpoints, permissions, membership rules
│   └── tasks-api.md         # Task endpoints, permissions, assignment rules
├── .gitignore
├── package.json             # npm workspaces + root scripts
└── README.md
```

## Prerequisites

- Node.js 22 or newer
- npm 10 or newer
- PostgreSQL 14+ running locally, or a PostgreSQL connection string (for example a hosted database)

## Installation

From the project root:

```bash
npm install
```

This installs dependencies for both workspaces. The server `postinstall` script also runs `prisma generate`.

## Environment Variables

Copy the example files and adjust values as needed. Never commit real `.env` files.

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

**`server/.env`**

| Variable         | Required | Default                 | Description                                                        |
| ---------------- | -------- | ----------------------- | ------------------------------------------------------------------ |
| `NODE_ENV`       | No       | `development`           | `development`, `test`, or `production`                             |
| `PORT`           | No       | `5000`                  | Port the API listens on                                            |
| `DATABASE_URL`   | Yes      | –                       | PostgreSQL connection string                                      |
| `CLIENT_URL`     | No       | `http://localhost:5173` | Frontend origin allowed by CORS                                    |
| `JWT_SECRET`     | Yes      | –                       | Token signing secret, at least 32 characters. Use a random value.  |
| `JWT_EXPIRES_IN` | No       | `1h`                    | Access token lifetime (for example `15m`, `1h`, `1d`)             |
| `BCRYPT_ROUNDS`  | No       | `12`                    | bcrypt cost factor, 4 to 15                                        |

**`client/.env`**

| Variable       | Required | Default                     | Description                              |
| -------------- | -------- | --------------------------- | ---------------------------------------- |
| `VITE_API_URL` | No       | `http://localhost:5000/api` | Backend API base URL (include `/api`)    |

## Database Setup

1. Make sure PostgreSQL is running and the database named in `DATABASE_URL` exists. For a local install:

   ```bash
   createdb task_team_db
   ```

   Or with Docker (once the Docker daemon is running):

   ```bash
   docker run --name task-team-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=task_team_db -p 5432:5432 -d postgres:17
   ```

2. Apply the first migration to create the tables, enums, indexes and foreign keys:

   ```bash
   npm run prisma:migrate -- --name init
   ```

The API starts even when PostgreSQL is not reachable, because Prisma connects lazily. The health check does not use the database. For the full schema reference, see [`docs/database-design.md`](docs/database-design.md).

## Run Commands

Open two terminals from the project root.

**Backend (http://localhost:5000)**

```bash
npm run dev:server
```

**Frontend (http://localhost:5173)**

```bash
npm run dev:client
```

Both apps run independently. The frontend reads `VITE_API_URL` and calls the backend through the shared Axios client. The landing page shows a live "Backend connection" card that calls `GET /api/health`.

## Other Commands

| Command                                | Description                               |
| -------------------------------------- | ----------------------------------------- |
| `npm run build`                        | Production build of the frontend (`client/dist`) |
| `npm run preview --workspace client`   | Preview the production frontend build     |
| `npm start`                            | Start the backend without watch mode      |
| `npm test`                             | Run backend tests with Vitest + Supertest |
| `npm run test:client`                  | Run frontend tests with Vitest + Testing Library |
| `npm run prisma:generate`              | Generate the Prisma client                |
| `npm run prisma:migrate -- --name <n>` | Create and apply a development migration  |
| `npm run prisma:studio`                | Open Prisma Studio                        |
| `npm run prisma:validate --workspace server` | Validate the Prisma schema          |
| `npm run prisma:deploy --workspace server`   | Apply existing migrations (production) |

## API

| Method | Endpoint           | Access   | Description                                        |
| ------ | ------------------ | -------- | -------------------------------------------------- |
| GET    | `/api/health`      | Public   | Returns JSON confirming the server is running      |
| POST   | `/api/auth/register` | Public | Register a new `TEAM_MEMBER` account               |
| POST   | `/api/auth/login`  | Public   | Log in and get a JWT access token                  |
| GET    | `/api/auth/me`     | Active user | Get the current user profile                    |
| GET    | `/api/users`       | `ADMIN`  | List users with pagination                         |
| GET    | `/api/users/:id`   | `ADMIN`  | Get one user by ID                                 |
| POST   | `/api/projects`    | `ADMIN`, `MANAGER` | Create a project with the manager as a member |
| GET    | `/api/projects`    | Active user (role-scoped) | List projects with pagination, search, filter and sort |
| GET    | `/api/projects/:id` | Active user with access | Project details, members and task counts |
| PATCH  | `/api/projects/:id` | `ADMIN`, or project manager | Update project details |
| DELETE | `/api/projects/:id` | `ADMIN`, or project manager | Delete a project (tasks block deletion) |
| GET    | `/api/projects/:id/members` | Active user with access | List project members |
| POST   | `/api/projects/:id/members` | `ADMIN`, or project manager | Add an active user to the project |
| DELETE | `/api/projects/:id/members/:userId` | `ADMIN`, or project manager | Remove a member (not the manager) |
| POST   | `/api/projects/:projectId/tasks` | `ADMIN`, or project manager | Create a task |
| GET    | `/api/projects/:projectId/tasks` | Active user with project view access | List tasks with pagination, search, filter and sort |
| GET    | `/api/tasks/:id` | Active user with project view access | Task details with safe project, creator and assignee |
| PATCH  | `/api/tasks/:id` | `ADMIN`, project manager, or assigned `TEAM_MEMBER` (status only) | Update a task |
| DELETE | `/api/tasks/:id` | `ADMIN`, or project manager | Delete a task |
| PATCH  | `/api/tasks/:id/assignee` | `ADMIN`, or project manager | Assign, reassign or unassign a task |

### Frontend authentication

The frontend has login, registration, session restore, protected routes, and a basic signed-in layout.

- Login (`/login`) calls `POST /api/auth/login` and stores the JWT in `localStorage`.
- Registration (`/register`) calls `POST /api/auth/register` and always creates a `TEAM_MEMBER` account. The client never sends a role.
- On page refresh, `AuthProvider` validates the stored token with `GET /api/auth/me`.
- Protected routes redirect signed-out users to `/login`. Signed-in users are sent from `/login` and `/register` to `/dashboard`.
- The Axios client adds `Authorization: Bearer <token>` to requests. A `401` from a protected request clears the session and returns the user to login. A `403` is shown as a permission error from the backend.
- Navigation by role: `ADMIN` sees Dashboard, Projects, Users. `MANAGER` sees Dashboard, Projects. `TEAM_MEMBER` sees Dashboard, Projects, My Tasks. Users is still a placeholder. The dashboard also has quick links to projects, My Tasks and (for `ADMIN`) users.
- Frontend role checks only change the UI. The backend still checks every request.

### Frontend project management

- `/projects` lists the projects returned by `GET /api/projects`. It shows name, description, status, manager, start date, end date and actions.
- The list supports name search, a status filter, sorting, and pagination. The API scopes the list by role.
- `ADMIN` and `MANAGER` users see a "New project" action. `/projects/new` creates a project with `POST /api/projects`. Only `ADMIN` users choose the manager. Managers become the manager of their new projects.
- `/projects/:id` shows project details, task counts and members from `GET /api/projects/:id`. The list of members is part of that response.
- `ADMIN` users and the project manager see edit and delete actions. `/projects/:id/edit` updates the project with `PATCH /api/projects/:id`. Delete asks for confirmation, then calls `DELETE /api/projects/:id`. A `409` message from the API is shown in the dialog when the project still has tasks.
- `ADMIN` users and the project manager can add and remove members. Admins pick an active user from `GET /api/users`. Managers enter the user ID. The project manager cannot be removed.
- These checks only change the UI. The backend checks every request again.

### Frontend task management

- `/projects/:projectId/tasks` lists tasks from `GET /api/projects/:projectId/tasks`. It shows title, description, status, priority, assignee, due date, created date and actions.
- The list uses backend search by title, status, priority and assignee filters, sorting, and pagination. It also has a Refresh action.
- `/tasks/:id` shows task details, the project, the creator and the assignee from `GET /api/tasks/:id`. It has a link back to the project task list.
- `ADMIN` users and the project manager see "New task" and can open `/projects/:projectId/tasks/new`. The assignee list comes from the project members in `GET /api/projects/:id`.
- `ADMIN` users and the project manager can edit all task fields at `/tasks/:id/edit`, assign or unassign a task with `PATCH /api/tasks/:id/assignee`, change status, and delete the task after confirmation.
- A `TEAM_MEMBER` sees task lists and details. The assigned team member can update only the status. Team members do not see create, edit, assign or delete controls.
- `/projects/:id` has task counts by status and links to the task list. Authorized roles also see a "New task" link.
- Frontend role checks only change the UI. The backend checks every request again.

### My Tasks page and dashboard

- `/tasks` and `/my-tasks` show the My Tasks page. It lists tasks assigned to the signed-in user. The backend has no global task list endpoint, so the page loads the accessible projects (`GET /api/projects?page=1&limit=100`) and then calls `GET /api/projects/:projectId/tasks` for each project with `assignedToId` set to the signed-in user.
- My Tasks supports title search, status and priority filters, sorting, and pagination. Search, filters and sorting are sent to each project task call; the results are merged, sorted and paginated in the browser.
- A failed project does not hide tasks from the other projects. The page shows a warning. If every project task call fails, it shows an error with Retry.
- Assigned `TEAM_MEMBER` users and project managers or admins can update a task status in the list. The client sends only `{ status }` to `PATCH /api/tasks/:id` and prevents double submits.
- The dashboard (`/dashboard`) shows summary cards for accessible projects and tasks, plus task sections for My Tasks, upcoming tasks, overdue tasks and recently created tasks. Each section shows up to 5 tasks and links to `/tasks`.
- Project and task counts on the dashboard come from the existing APIs. Project totals come from `GET /api/projects`. Task counts for `ADMIN` and `MANAGER` come from the task counts in `GET /api/projects/:id` for each accessible project. Team members see personal task counts from their assigned tasks.
- Failed requests show "Unavailable", not zero. Partial failures show a "Partial" note.
- Limits: My Tasks loads at most 100 projects and at most 100 matching tasks per project. A notice appears when these limits apply. There is no due date filter because the task API does not support one. A global `GET /api/tasks` endpoint with `assignedToId` support would remove these limits.

Health example response:

```json
{
  "status": "ok",
  "message": "Server is running",
  "environment": "development",
  "uptime": 12.34,
  "timestamp": "2026-12-20T10:00:00.000Z"
}
```

Success responses use `{ "success": true, "message": "...", "data": {...} }`.
Error responses use one JSON shape: `{ "success": false, "message": "...", "errors": [] }`.

See [`docs/authentication.md`](docs/authentication.md) for request and response examples, token handling, and role rules. See [`docs/projects-api.md`](docs/projects-api.md) for project request examples, query parameters, the permission matrix, and membership rules. See [`docs/tasks-api.md`](docs/tasks-api.md) for task request examples, query parameters, field-level update permissions, and assignment rules.

## Production Notes

- `npm run build` creates the frontend static files in `client/dist/`.
- For production the API serves only `/api/*` currently. The built frontend can be hosted on any static host, or served by Express in a later phase.
- Configure `VITE_API_URL` at build time to point to the deployed API.
- Set `NODE_ENV=production` and a strong `DATABASE_URL` on the server. Do not use the sample values from `.env.example`.
