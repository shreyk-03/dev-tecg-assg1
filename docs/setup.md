# Setup and Design Decisions

This document explains the main decisions made while setting up the project foundation.

## 1. Monorepo with npm workspaces

The repository uses npm's built-in `workspaces` field in the root `package.json` instead of a tool such as Turborepo or Lerna.

- One `npm install` at the root installs both `client` and `server`.
- One lockfile keeps dependency versions consistent.
- Root scripts such as `npm run dev:client` and `npm run dev:server` call workspace scripts.
- No extra tooling is needed.

The client and server stay independent. Each has its own `package.json`, and each can be started on its own.

## 2. Frontend: Vite + React + JavaScript

- Vite gives fast development startup and a simple production build.
- The project uses plain JavaScript (`.jsx`) as requested. No TypeScript setup is added.
- `@vitejs/plugin-react` provides Fast Refresh and the React JSX transform.

## 3. Tailwind CSS v4

The installed version is Tailwind CSS v4. Version 4 has a different setup from v3:

- It uses the `@tailwindcss/vite` plugin in `client/vite.config.js`.
- `client/src/index.css` contains only `@import "tailwindcss";`.
- No `tailwind.config.js`, no `postcss.config.js`, and no `content` array are needed. Tailwind v4 detects source files automatically.

## 4. Routing

`react-router-dom` v7 is used in declarative mode (`BrowserRouter`, `Routes`, `Route`). The route table lives in `src/App.jsx`. A `Layout` route renders the shared navbar, `Outlet`, and footer. Unknown paths render the 404 page.

## 5. Shared Axios client

`client/src/lib/api.js` creates one Axios instance with:

- `baseURL` from `VITE_API_URL`. If the variable is missing, it falls back to `http://localhost:5000/api`.
- A 10 second timeout.
- A response interceptor that converts every failure into an `ApiError` with a readable message and the HTTP status.

Feature modules call `apiClient` through small files in `src/api/` (for example `src/api/health.js`). This keeps request logic out of components and gives one place for future auth headers.

The frontend calls the backend directly (no Vite dev proxy), so the same setup works for a separately hosted frontend. CORS on the server allows only `CLIENT_URL`.

## 6. Backend: Express 5 with ES modules

- `"type": "module"` in `server/package.json` makes the server use ES modules. All imports use explicit file extensions, which Node requires for ESM.
- `src/app.js` builds the Express app and exports it. `src/server.js` starts the HTTP server and handles graceful shutdown. Separating them lets Supertest test the app without opening a port.
- `node --watch` replaces nodemon for development reloads. It is built into Node 22.

## 7. Middleware order

1. `cors` — allows the configured frontend origin.
2. `express.json` — parses JSON bodies with a 1 MB limit.
3. `/api` router — API routes.
4. 404 handler — returns JSON for unknown routes.
5. Error handler — returns JSON for all errors.

The error handler maps known error types to responses:

- `AppError` (custom) — its status code and message.
- `ZodError` — 400 with field-level issues.
- Malformed JSON from `express.json` — 400 "Invalid JSON payload".
- Anything else — 500. Details are hidden in production and logged to the console.

Error responses use one shape: `{ success: false, message, errors: [] }`. Success responses from the auth and user routes use `{ success: true, message, data }`.

## 8. Environment validation with Zod

`server/src/config/env.js` loads `server/.env` with dotenv and validates the values with Zod once at startup. If a required value is missing or invalid, the process prints the problem and exits immediately. The rest of the code imports the frozen `env` object instead of reading `process.env` directly.

## 9. Prisma 7 and PostgreSQL

The stable Prisma 7 line (`7.10.1`) is used. Prisma 7 differs from older versions:

- **Configuration file:** The datasource URL is defined in `server/prisma.config.js`, not in `schema.prisma`. Prisma 7 does not load `.env` automatically, so the config file loads dotenv itself.
- **Generator:** The schema uses the `prisma-client-js` generator. It writes a ready-to-use JavaScript client to `node_modules/@prisma/client`, which fits this plain-JavaScript project. The newer `prisma-client` generator was tested first, but it only emits TypeScript by default, and its plain-JS option (`generatedFileExtension = "js"`) is still unstable in Prisma 7.10.1: a second `prisma generate` run fails on the existing output folder. `prisma-client-js` is still supported in Prisma 7 and regenerates cleanly. The client is rebuilt by the server `postinstall` script on install.
- **Driver adapter:** Prisma 7 requires a driver adapter for SQL databases. `src/config/prisma.js` uses `@prisma/adapter-pg` with the `pg` driver and `DATABASE_URL`.
- **Lazy connection:** `PrismaClient` connects on the first query. The API and its health check work before a database is available.

The relational schema (User, Project, Task, ProjectMember) is defined in `server/prisma/schema.prisma`. See `docs/database-design.md` for the full model and relation reference.

## 10. Testing

Vitest and Supertest are configured in `server/`. Tests import `app` directly, so they do not need an open port or a database. The Vitest config sets placeholder environment variables for the test run only.

## 11. Dependencies left out on purpose

- **nodemon / tsx** — not needed; Node 22 has `--watch` and the project uses plain JavaScript.
- **bcrypt and jsonwebtoken** — not part of the initial setup; they were added in the authentication phase (see `docs/authentication.md`).
- **helmet, morgan, and similar extras** — not required for the initial setup. They can be added when the API grows.
