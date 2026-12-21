# Database Design

This document describes the relational database schema for the Task & Team Collaboration Management System. The schema lives in `server/prisma/schema.prisma` and targets PostgreSQL through Prisma ORM 7.

> Status: the schema is defined, validated and the Prisma client is generated. It has **not** been applied to a live database yet, because PostgreSQL is not available in the current environment. See [Database Setup](#database-setup).

## Overview

The schema has four models: `User`, `Project`, `Task`, and `ProjectMember`. All primary keys are UUIDs. Tables and columns use snake_case names in SQL (through `@@map` and `@map`), while Prisma model fields use camelCase for JavaScript.

## Models

### User (`users`)

A person who signs in to the system.

| Field          | Type            | Notes                                            |
| -------------- | --------------- | ------------------------------------------------ |
| `id`           | `String` (UUID) | Primary key, default `uuid()`                    |
| `name`         | `String(120)`   | Display name                                     |
| `email`        | `String(255)`   | Unique; used for sign-in                         |
| `passwordHash` | `String(255)`   | Hash only, never the plain password              |
| `role`         | `Role`          | Default `TEAM_MEMBER`                             |
| `isActive`     | `Boolean`       | Default `true`; inactive users cannot sign in    |
| `createdAt`    | `DateTime`      | Default `now()`                                  |
| `updatedAt`    | `DateTime`      | Updated automatically by Prisma                  |

### Project (`projects`)

A unit of work that groups tasks. Each project has exactly one manager.

| Field         | Type              | Notes                                         |
| ------------- | ----------------- | --------------------------------------------- |
| `id`          | `String` (UUID)   | Primary key                                   |
| `name`        | `String(150)`     | Project title                                 |
| `description` | `String?` (Text)  | Optional details                              |
| `status`      | `ProjectStatus`   | Default `PLANNING`                            |
| `startDate`   | `DateTime?`       | Optional planned start                        |
| `endDate`     | `DateTime?`       | Optional planned end                          |
| `managerId`   | `String` (UUID)   | Required; references `User.id`                |
| `createdAt`   | `DateTime`        | Default `now()`                               |
| `updatedAt`   | `DateTime`        | Updated automatically by Prisma               |

### Task (`tasks`)

A single piece of work inside a project.

| Field         | Type              | Notes                                             |
| ------------- | ----------------- | ------------------------------------------------- |
| `id`          | `String` (UUID)   | Primary key                                       |
| `title`       | `String(200)`     | Task title                                        |
| `description` | `String?` (Text)  | Optional details                                  |
| `status`      | `TaskStatus`      | Default `TODO`                                     |
| `priority`    | `TaskPriority`    | Default `MEDIUM`                                   |
| `dueDate`     | `DateTime?`       | Optional deadline                                 |
| `projectId`   | `String` (UUID)   | Required; references `Project.id`                 |
| `assigneeId`  | `String?` (UUID)  | Optional; references `User.id`. `null` = unassigned |
| `createdById` | `String` (UUID)   | Required; references `User.id`                    |
| `createdAt`   | `DateTime`        | Default `now()`                                   |
| `updatedAt`   | `DateTime`        | Updated automatically by Prisma                   |

### ProjectMember (`project_members`)

The membership link between users and projects. A user can join many projects, and a project can have many members.

| Field       | Type            | Notes                               |
| ----------- | --------------- | ----------------------------------- |
| `id`        | `String` (UUID) | Primary key                         |
| `projectId` | `String` (UUID) | Required; references `Project.id`   |
| `userId`    | `String` (UUID) | Required; references `User.id`      |
| `joinedAt`  | `DateTime`      | Default `now()`                     |

The pair (`projectId`, `userId`) is unique, so a user cannot be added to the same project twice.

## Relationship Overview

| Relation                          | Type        | Foreign key                     | On delete   | On update |
| --------------------------------- | ----------- | ------------------------------- | ----------- | --------- |
| User (manager) → Projects         | One-to-many | `projects.manager_id`           | `Restrict`  | `Cascade` |
| Project → Tasks                   | One-to-many | `tasks.project_id`              | `Restrict`  | `Cascade` |
| User (assignee) → Tasks           | One-to-many | `tasks.assignee_id` (nullable)  | `SetNull`   | `Cascade` |
| User (creator) → Tasks            | One-to-many | `tasks.created_by_id`           | `Restrict`  | `Cascade` |
| Project ↔ Users (via membership)  | Many-to-many| `project_members.project_id`    | `Cascade`   | `Cascade` |
| User ↔ Projects (via membership)  | Many-to-many| `project_members.user_id`       | `Cascade`   | `Cascade` |

Prisma relation names make each relation unambiguous:

- `ProjectManager`: `User.managedProjects` ↔ `Project.manager`
- `ProjectTasks`: `Project.tasks` ↔ `Task.project`
- `TaskAssignee`: `User.assignedTasks` ↔ `Task.assignee`
- `TaskCreator`: `User.createdTasks` ↔ `Task.createdBy`
- `ProjectMembers`: `Project.members` ↔ `ProjectMember.project`
- `UserProjectMemberships`: `User.projectMemberships` ↔ `ProjectMember.user`

### ER Diagram

```mermaid
erDiagram
    USER ||--o{ PROJECT : "manages (ProjectManager)"
    USER ||--o{ TASK : "is assigned (TaskAssignee)"
    USER ||--o{ TASK : "creates (TaskCreator)"
    USER ||--o{ PROJECT_MEMBER : "has memberships (UserProjectMemberships)"
    PROJECT ||--o{ TASK : "contains (ProjectTasks)"
    PROJECT ||--o{ PROJECT_MEMBER : "has members (ProjectMembers)"

    USER {
        uuid id PK
        varchar name
        varchar email UK
        varchar password_hash
        Role role
        boolean is_active
        timestamp created_at
        timestamp updated_at
    }

    PROJECT {
        uuid id PK
        varchar name
        text description
        ProjectStatus status
        timestamp start_date
        timestamp end_date
        uuid manager_id FK
        timestamp created_at
        timestamp updated_at
    }

    TASK {
        uuid id PK
        varchar title
        text description
        TaskStatus status
        TaskPriority priority
        timestamp due_date
        uuid project_id FK
        uuid assignee_id FK
        uuid created_by_id FK
        timestamp created_at
        timestamp updated_at
    }

    PROJECT_MEMBER {
        uuid id PK
        uuid project_id FK
        uuid user_id FK
        timestamp joined_at
    }
```

## Enums

Enums are enforced by PostgreSQL enum types, so invalid values are rejected by the database.

| Enum            | Values                                    | Used by          | Default        |
| --------------- | ----------------------------------------- | ---------------- | -------------- |
| `Role`          | `ADMIN`, `MANAGER`, `TEAM_MEMBER`         | `User.role`      | `TEAM_MEMBER`  |
| `ProjectStatus` | `PLANNING`, `ACTIVE`, `COMPLETED`, `ON_HOLD` | `Project.status` | `PLANNING`     |
| `TaskStatus`    | `TODO`, `IN_PROGRESS`, `COMPLETED`        | `Task.status`    | `TODO`         |
| `TaskPriority`  | `LOW`, `MEDIUM`, `HIGH`, `URGENT`         | `Task.priority`  | `MEDIUM`       |

The defaults are a starting state only. For example, a task starts as `TODO` with `MEDIUM` priority.

## Constraints and Indexes

### Unique constraints

- `users.email` — no two accounts can share an email address. This also creates a unique index on `email`.
- `project_members (project_id, user_id)` — prevents duplicate project memberships.

### Check-like rules

- `assignee_id` is nullable, so a task can exist without an assignee.
- `project_id`, `manager_id`, and `created_by_id` are required.
- `password_hash` is required and stores only a hash.

PostgreSQL check constraints (for example `end_date >= start_date`) are not added in this phase. They can be added with a custom SQL migration when the project rules are final.

### Indexes

| Table           | Indexed columns | Why |
| --------------- | --------------- | --- |
| `users`         | `email` (unique), `role` | Look up a user at sign-in; filter users by role for dashboards |
| `projects`      | `manager_id`, `status` | List the projects of a manager; filter projects by status |
| `tasks`         | `project_id`, `assignee_id`, `created_by_id`, `status`, `priority` | List tasks of a project or user; filter boards by status or priority |
| `project_members` | (`project_id`, `user_id`) (unique), `user_id` | Fast membership checks; list all projects of a user |

Prisma does not add indexes for relation fields on PostgreSQL. The indexes above are declared with `@@index`. Composite indexes can be added later, based on real query patterns.

### Delete behavior (protecting important records)

Foreign keys use `onUpdate: Cascade` and these delete rules:

- **Deleting a user is restricted** while the user manages projects or created tasks (`Restrict`). This prevents losing project ownership and task history.
- **Deleting a user sets `assignee_id` to `NULL`** on tasks assigned to that user (`SetNull`). The tasks stay, but become unassigned.
- **Deleting a project is restricted** while it still has tasks (`Restrict`). A project with tasks cannot be deleted by accident. Remove or move the tasks first.
- **Deleting a project or a user removes its membership rows** (`Cascade`). Membership rows are links, not important records.

Because of these rules, normal account deactivation should use `User.isActive = false` instead of deletion.

## Database Setup

Prisma 7 takes the connection URL from `server/prisma.config.js`. The value comes from `DATABASE_URL` in `server/.env` (see `server/.env.example`). No credentials are stored in the schema.

1. Install and start PostgreSQL 14 or newer.

2. Create the database named in `DATABASE_URL` (default: `task_team_db`):

   ```bash
   createdb task_team_db
   ```

3. Make sure `server/.env` exists:

   ```bash
   cp server/.env.example server/.env
   ```

   Edit `DATABASE_URL` if your user, password, host, port, or database name differ.

4. Run the first migration from the project root:

   ```bash
   npm run prisma:migrate -- --name init
   ```

   This creates the enum types, tables, indexes, and foreign keys, and applies them to the database. It also creates `server/prisma/migrations/`, which should be committed.

5. Optional checks:

   ```bash
   npm run prisma:validate --workspace server
   npm run prisma:generate
   npm run prisma:studio
   ```

For production and shared environments, apply existing migrations with `npm run prisma:deploy --workspace server` instead of `migrate dev`.

## What Is Verified Without PostgreSQL

These checks run without a database connection:

- `prisma validate` — the schema is syntactically and semantically valid.
- `prisma format` — the schema is formatted.
- `prisma generate` — the Prisma client is generated from the schema.
- `npm test` — schema tests confirm the expected models, fields, enums, indexes, unique constraints, and delete rules, and confirm the generated client exports the enums.

These steps require a running PostgreSQL instance:

- `prisma migrate dev --name init` — creates and applies the real tables.
- Any query against the database (inserts, reads, foreign key checks).
