# Authentication and Authorization

This document explains the authentication and authorization foundation of the API: registration, login, JWT access tokens, middleware, and role-based access control.

> Scope: this document covers authentication and the admin-only user read endpoints. Project endpoints are documented in `docs/projects-api.md`. Task and dashboard APIs are not built yet.

## Endpoints

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Create a new `TEAM_MEMBER` account |
| `POST` | `/api/auth/login` | Public | Verify credentials and get a JWT |
| `GET` | `/api/auth/me` | Any active user | Get the current user's profile |
| `GET` | `/api/users` | `ADMIN` only | List users with pagination |
| `GET` | `/api/users/:id` | `ADMIN` only | Get one user by ID |

All responses use one structure.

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

For validation errors, `errors` contains one item per problem: `{ "path": "email", "message": "..." }`.

## Registration Flow

`POST /api/auth/register`

1. `validate(registerSchema)` checks the body with Zod:
   - `name`: text, trimmed, 2 to 120 characters.
   - `email`: text, trimmed, lower-cased, valid email format, up to 255 characters.
   - `password`: at least 8 characters, at most 72 bytes, with at least one letter and one number.
   - Any other field (for example `role`) is removed by Zod and ignored.
2. `auth.service.registerUser` checks whether the email already exists. If it does, the API returns `409`.
3. The password is hashed with bcrypt. The plain password is never stored or logged.
4. The user row is created with `role: TEAM_MEMBER` and `isActive: true`. The role comes from server code, never from the request body.
5. If two requests with the same email arrive at the same time, the database unique constraint fails (Prisma error `P2002`). The service maps this error to `409` with the same message.
6. The API returns `201` with the safe user object. `passwordHash` is never included.

Request:

```json
{
  "name": "Demo User",
  "email": "demo@example.com",
  "password": "StrongPassword123"
}
```

Response `201`:

```json
{
  "success": true,
  "message": "User registered successfully.",
  "data": {
    "user": {
      "id": "11111111-1111-4111-8111-111111111111",
      "name": "Demo User",
      "email": "demo@example.com",
      "role": "TEAM_MEMBER",
      "isActive": true,
      "createdAt": "2026-12-20T10:00:00.000Z",
      "updatedAt": "2026-12-20T10:00:00.000Z"
    }
  }
}
```

Duplicate email, response `409`:

```json
{
  "success": false,
  "message": "An account with this email already exists.",
  "errors": []
}
```

Invalid input, response `400`:

```json
{
  "success": false,
  "message": "Validation failed",
  "errors": [
    { "path": "email", "message": "Enter a valid email address" },
    { "path": "password", "message": "Password must be at least 8 characters" }
  ]
}
```

## Login Flow

`POST /api/auth/login`

1. `validate(loginSchema)` checks that `email` is valid and `password` is present. Email is trimmed and lower-cased before lookup.
2. `auth.service.loginUser` finds the user by email.
3. The password is compared with the stored bcrypt hash using `bcrypt.compare`.
4. If the email is unknown or the password is wrong, the API returns the same generic `401`: "Invalid email or password." This does not reveal which part was wrong. When the email is unknown, bcrypt still compares against a dummy hash, so both cases take about the same time.
5. If the account is inactive (`isActive: false`), the API returns `403` and no token.
6. The API signs a JWT with the user ID and role, and returns it with the safe user object.

Request:

```json
{
  "email": "demo@example.com",
  "password": "StrongPassword123"
}
```

Response `200`:

```json
{
  "success": true,
  "message": "Login successful.",
  "data": {
    "token": "<jwt>",
    "tokenType": "Bearer",
    "expiresIn": "1h",
    "user": {
      "id": "11111111-1111-4111-8111-111111111111",
      "name": "Demo User",
      "email": "demo@example.com",
      "role": "TEAM_MEMBER",
      "isActive": true,
      "createdAt": "2026-12-20T10:00:00.000Z",
      "updatedAt": "2026-12-20T10:00:00.000Z"
    }
  }
}
```

Wrong password or unknown email, response `401`:

```json
{
  "success": false,
  "message": "Invalid email or password.",
  "errors": []
}
```

Inactive account, response `403`:

```json
{
  "success": false,
  "message": "This account is inactive. Contact an administrator.",
  "errors": []
}
```

## JWT Authentication Flow

1. The client sends the token in the `Authorization` header:

   ```
   Authorization: Bearer <token>
   ```

2. `authenticate` middleware reads the header, checks the `Bearer <token>` format, and verifies the token with `jsonwebtoken`:
   - signature with `JWT_SECRET`
   - algorithm `HS256` only
   - issuer `task-team-api` and audience `task-team-client`
   - expiry (`exp`)
3. The token payload contains `sub` (user ID) and `role`. The middleware uses `sub` to load the current user from the database.
4. If the user no longer exists, the request gets `401`.
5. `req.user` is set to the safe user object from the database (no `passwordHash`). From this point, the database role and active status are the source of truth, not the token claims.
6. `requireActiveUser` rejects inactive accounts with `403`.
7. `requireRole(...roles)` checks `req.user.role` against the allowed roles and returns `403` when it does not match.

### Token errors

| Situation | Status | Message |
| --- | --- | --- |
| No `Authorization` header | `401` | `Authentication required. Provide a Bearer token.` |
| Wrong scheme or malformed header | `401` | `Invalid authorization header. Use the format: Bearer <token>.` |
| Bad signature, wrong algorithm, wrong issuer/audience, garbage token | `401` | `Invalid authentication token.` |
| Expired token | `401` | `Your session has expired. Please sign in again.` |
| Token user no longer exists | `401` | `Authentication failed. The account no longer exists.` |
| Inactive account | `403` | `This account is inactive. Contact an administrator.` |
| Role not allowed | `403` | `You do not have permission to access this resource.` |

## Current User

`GET /api/auth/me` with `Authorization: Bearer <token>`.

Response `200`:

```json
{
  "success": true,
  "message": "Authenticated user profile.",
  "data": {
    "user": {
      "id": "11111111-1111-4111-8111-111111111111",
      "name": "Demo User",
      "email": "demo@example.com",
      "role": "TEAM_MEMBER",
      "isActive": true,
      "createdAt": "2026-12-20T10:00:00.000Z",
      "updatedAt": "2026-12-20T11:00:00.000Z"
    }
  }
}
```

## Admin User Endpoints

Both endpoints require an active user with role `ADMIN`. The whole router uses `authenticate`, `requireActiveUser`, and `requireRole(Role.ADMIN)`.

### `GET /api/users`

Query parameters:

| Name | Type | Default | Rules |
| --- | --- | --- | --- |
| `page` | integer | `1` | At least 1 |
| `limit` | integer | `20` | 1 to 100 |

Response `200`:

```json
{
  "success": true,
  "message": "Users retrieved successfully.",
  "data": {
    "users": [
      {
        "id": "11111111-1111-4111-8111-111111111111",
        "name": "Demo User",
        "email": "demo@example.com",
        "role": "TEAM_MEMBER",
        "isActive": true,
        "createdAt": "2026-12-20T10:00:00.000Z",
        "updatedAt": "2026-12-20T10:00:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 1,
      "totalPages": 1
    }
  }
}
```

### `GET /api/users/:id`

- `id` must be a UUID. Otherwise the API returns `400` with `errors[0].path = "id"`.
- Response `200`: `{ "success": true, "message": "User retrieved successfully.", "data": { "user": { ... } } }`
- Missing user, response `404`:

```json
{
  "success": false,
  "message": "User not found.",
  "errors": []
}
```

Creating users, changing roles, and deleting users are not implemented in this phase.

## Password Hashing

- `bcrypt` is used with a cost factor from `BCRYPT_ROUNDS` (default `12`, tests use `4` for speed).
- Every hash gets its own random salt, so the same password produces different hashes.
- Only `passwordHash` is stored. The plain password exists only in memory during the request.
- Passwords are limited to 72 bytes because bcrypt ignores all bytes after the first 72.
- `toSafeUser()` copies only `id`, `name`, `email`, `role`, `isActive`, `createdAt`, and `updatedAt`. All API responses pass user data through it, so `passwordHash` cannot leak.

## Middleware

| Middleware | File | Purpose |
| --- | --- | --- |
| `validate(schema, source)` | `src/middleware/validate.js` | Validates `body`, `query`, or `params` with Zod. Parsed data goes to `req.validated[source]`. |
| `authenticate` | `src/middleware/authenticate.js` | Verifies the Bearer token, loads the current user from the database, sets `req.user`. |
| `requireActiveUser` | `src/middleware/requireActiveUser.js` | Rejects inactive accounts (`403`). Use after `authenticate`. |
| `requireRole(...roles)` | `src/middleware/requireRole.js` | Allows only the listed roles (`403` otherwise). Use after `authenticate` and `requireActiveUser`. |
| `notFoundHandler` | `src/middleware/notFoundHandler.js` | Returns the JSON `404` shape. |
| `errorHandler` | `src/middleware/errorHandler.js` | Converts every error to the JSON error shape. |

Protected route pattern:

```js
router.get('/example', authenticate, requireActiveUser, requireRole(Role.ADMIN), handler);
```

## Role-Based Authorization

Roles are `ADMIN`, `MANAGER`, and `TEAM_MEMBER`. New registrations always get `TEAM_MEMBER`.

- Authorization checks run on the server. Changing React state, hiding buttons, or editing token claims does not change what the server allows.
- Roles come from the database on every request. If an admin is changed to `TEAM_MEMBER`, the old admin token stops working for admin routes at once. If a user is deactivated, the next request gets `403`, even if the token has not expired.
- `admin`-only routes: `GET /api/users` and `GET /api/users/:id`.

## Error Handling

The central error handler maps errors to safe responses:

| Error | Status | Message |
| --- | --- | --- |
| Zod validation error | `400` | `Validation failed` + `errors` list |
| Malformed JSON body | `400` | `Invalid JSON payload` |
| Body too large | `413` | `Request body is too large.` |
| Custom `AppError` | Its status | Its message (for example `401`, `403`, `404`, `409`) |
| Prisma `P2002` (unique) | `409` | `A record with this unique value already exists.` |
| Prisma `P2025` (not found) | `404` | `The requested record was not found.` |
| Prisma `P2003` (foreign key) | `409` | `This operation conflicts with a related record.` |
| Prisma `P2000` (too long) | `400` | `A value is too long for a database field.` |
| Anything else | `500` | `Internal server error` |

- For `500` errors, the real error is logged on the server only. Stack traces and database messages never go to the client.

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `JWT_SECRET` | Yes | – | Secret for signing tokens. At least 32 characters. Use a long random value in real environments. |
| `JWT_EXPIRES_IN` | No | `1h` | Token lifetime. Accepts values such as `15m`, `1h`, `1d`. |
| `BCRYPT_ROUNDS` | No | `12` | bcrypt cost factor, 4 to 15. |

See `server/.env.example` for sample values. Never commit a real `server/.env`; it is in `.gitignore`.

Generate a strong secret for local use with:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

## Security Considerations

- Passwords are hashed with bcrypt and never stored, returned, or logged in plain text.
- Email is normalized (trim + lower-case) before lookup and storage, so `Demo@Example.com` and `demo@example.com` are the same account.
- Registration ignores any client-supplied role. New accounts are always `TEAM_MEMBER`.
- Login failures use one generic message. Inactive accounts get no token.
- Tokens are limited to `HS256` and checked for issuer, audience, and expiry.
- Protected routes reload the user from the database. Role changes and deactivation take effect immediately.
- Response serialization is whitelist-based (`toSafeUser`), so `passwordHash` never appears in a response.
- User IDs and roles in request bodies are never trusted. The authenticated identity comes only from the verified token plus the database.
- Unknown fields are stripped by Zod. Query strings are validated and typed.
- Error responses hide stack traces and database details. Server logs keep the details.
- `server/.env` is gitignored. Only `.env.example` with sample values is committed.
- Public endpoints (`register`, `login`) are not rate-limited yet. Add rate limiting before production use.

## Testing

Database-independent tests (no PostgreSQL needed):

- `server/tests/auth.test.js` — Prisma is mocked with `vi.mock`. Covers registration success, validation errors, duplicate email (pre-check and `P2002`), password hashing (bcrypt format, salt, `bcrypt.compare`), safe responses, login success, wrong password, unknown email, inactive account, `/me` with valid, missing, malformed, invalid-signature, malformed-string, expired, deleted-user, and inactive-user tokens, plus role revalidation from the database.
- `server/tests/users.test.js` — Prisma is mocked. Covers admin listing with pagination, query validation, team member forbidden, stale-admin-token downgrade, inactive admin, missing token, get-by-ID success, `404` missing user, `400` invalid UUID, and forbidden member access.
- `server/tests/health.test.js` and `server/tests/schema.test.js` — existing API and schema tests.

Requires a running PostgreSQL instance (not covered by automated tests yet):

- Running the real registration and login flows against the `users` table.
- Applying migrations with `prisma migrate dev --name init`.
- Real uniqueness and foreign key behavior on the database.

For manual checks after PostgreSQL is running, use the examples in this document with `curl` or an API client.
