import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ProjectStatus, Role, TaskPriority, TaskStatus } from '@prisma/client';

/**
 * Static checks on prisma/schema.prisma and the generated client.
 * These tests do not need a running PostgreSQL instance.
 */
const schemaPath = fileURLToPath(new URL('../prisma/schema.prisma', import.meta.url));
const schema = readFileSync(schemaPath, 'utf8');

/** Returns the text between `model Name {` and its closing brace. */
function getModelBlock(name) {
  const match = schema.match(new RegExp(`model ${name} \\{([\\s\\S]*?)\\n\\}`));
  if (!match) throw new Error(`Model ${name} not found in schema.prisma`);
  return match[1];
}

/** Returns the text between `enum Name {` and its closing brace. */
function getEnumValues(name) {
  const match = schema.match(new RegExp(`enum ${name} \\{([\\s\\S]*?)\\n\\}`));
  if (!match) throw new Error(`Enum ${name} not found in schema.prisma`);
  return match[1]
    .split('\n')
    .map((line) => line.replace(/\/\/.*$/, '').trim())
    .filter(Boolean);
}

describe('schema models', () => {
  it('defines exactly the four expected models', () => {
    const models = [...schema.matchAll(/^model (\w+) \{/gm)].map((m) => m[1]);
    expect(models.sort()).toEqual(['Project', 'ProjectMember', 'Task', 'User']);
  });

  it.each([
    ['User', 'users'],
    ['Project', 'projects'],
    ['Task', 'tasks'],
    ['ProjectMember', 'project_members'],
  ])('%s maps to table %s', (model, table) => {
    expect(getModelBlock(model)).toContain(`@@map("${table}")`);
  });

  it('uses UUID primary keys on every model', () => {
    for (const model of ['User', 'Project', 'Task', 'ProjectMember']) {
      const block = getModelBlock(model);
      expect(block).toMatch(/id\s+String\s+@id\s+@default\(uuid\(\)\)\s+@db\.Uuid/);
    }
  });

  it('has the required User fields and defaults', () => {
    const block = getModelBlock('User');
    expect(block).toMatch(/name\s+String/);
    expect(block).toMatch(/email\s+String\s+@unique/);
    expect(block).toMatch(/passwordHash\s+String/);
    expect(block).toMatch(/role\s+Role\s+@default\(TEAM_MEMBER\)/);
    expect(block).toMatch(/isActive\s+Boolean\s+@default\(true\)/);
    expect(block).toMatch(/createdAt\s+DateTime\s+@default\(now\(\)\)/);
    expect(block).toMatch(/updatedAt\s+DateTime\s+@updatedAt/);
  });

  it('has the required Project fields and defaults', () => {
    const block = getModelBlock('Project');
    expect(block).toMatch(/name\s+String/);
    expect(block).toMatch(/description\s+String\?/);
    expect(block).toMatch(/status\s+ProjectStatus\s+@default\(PLANNING\)/);
    expect(block).toMatch(/startDate\s+DateTime\?/);
    expect(block).toMatch(/endDate\s+DateTime\?/);
    expect(block).toMatch(/managerId\s+String\s+@map\("manager_id"\)\s+@db\.Uuid/);
    expect(block).toMatch(/createdAt\s+DateTime\s+@default\(now\(\)\)/);
    expect(block).toMatch(/updatedAt\s+DateTime\s+@updatedAt/);
  });

  it('has the required Task fields and defaults', () => {
    const block = getModelBlock('Task');
    expect(block).toMatch(/title\s+String/);
    expect(block).toMatch(/description\s+String\?/);
    expect(block).toMatch(/status\s+TaskStatus\s+@default\(TODO\)/);
    expect(block).toMatch(/priority\s+TaskPriority\s+@default\(MEDIUM\)/);
    expect(block).toMatch(/dueDate\s+DateTime\?/);
    expect(block).toMatch(/projectId\s+String\s+@map\("project_id"\)\s+@db\.Uuid/);
    expect(block).toMatch(/assigneeId\s+String\?\s+@map\("assignee_id"\)\s+@db\.Uuid/);
    expect(block).toMatch(/createdById\s+String\s+@map\("created_by_id"\)\s+@db\.Uuid/);
    expect(block).toMatch(/createdAt\s+DateTime\s+@default\(now\(\)\)/);
    expect(block).toMatch(/updatedAt\s+DateTime\s+@updatedAt/);
  });

  it('has the required ProjectMember fields and unique membership', () => {
    const block = getModelBlock('ProjectMember');
    expect(block).toMatch(/projectId\s+String\s+@map\("project_id"\)\s+@db\.Uuid/);
    expect(block).toMatch(/userId\s+String\s+@map\("user_id"\)\s+@db\.Uuid/);
    expect(block).toMatch(/joinedAt\s+DateTime\s+@default\(now\(\)\)/);
    expect(block).toContain('@@unique([projectId, userId])');
  });
});

describe('schema enums', () => {
  it.each([
    ['Role', ['ADMIN', 'MANAGER', 'TEAM_MEMBER']],
    ['ProjectStatus', ['PLANNING', 'ACTIVE', 'COMPLETED', 'ON_HOLD']],
    ['TaskStatus', ['TODO', 'IN_PROGRESS', 'COMPLETED']],
    ['TaskPriority', ['LOW', 'MEDIUM', 'HIGH', 'URGENT']],
  ])('%s has the expected values', (name, values) => {
    expect(getEnumValues(name)).toEqual(values);
  });

  it('matches the enums exported by the generated Prisma client', () => {
    expect(Role).toEqual({ ADMIN: 'ADMIN', MANAGER: 'MANAGER', TEAM_MEMBER: 'TEAM_MEMBER' });
    expect(ProjectStatus).toEqual({
      PLANNING: 'PLANNING',
      ACTIVE: 'ACTIVE',
      COMPLETED: 'COMPLETED',
      ON_HOLD: 'ON_HOLD',
    });
    expect(TaskStatus).toEqual({
      TODO: 'TODO',
      IN_PROGRESS: 'IN_PROGRESS',
      COMPLETED: 'COMPLETED',
    });
    expect(TaskPriority).toEqual({
      LOW: 'LOW',
      MEDIUM: 'MEDIUM',
      HIGH: 'HIGH',
      URGENT: 'URGENT',
    });
  });
});

describe('schema relationships and indexes', () => {
  it('defines named relations for every foreign key', () => {
    expect(getModelBlock('User')).toContain('@relation("ProjectManager")');
    expect(getModelBlock('User')).toContain('@relation("TaskAssignee")');
    expect(getModelBlock('User')).toContain('@relation("TaskCreator")');
    expect(getModelBlock('User')).toContain('@relation("UserProjectMemberships")');
    expect(getModelBlock('Project')).toContain('@relation("ProjectTasks")');
    expect(getModelBlock('Project')).toContain('@relation("ProjectMembers")');
    expect(getModelBlock('Task')).toContain('@relation("ProjectTasks", fields: [projectId], references: [id]');
    expect(getModelBlock('Task')).toContain('@relation("TaskAssignee", fields: [assigneeId], references: [id]');
    expect(getModelBlock('Task')).toContain('@relation("TaskCreator", fields: [createdById], references: [id]');
  });

  it('restricts deletion of important records and nulls only the assignee', () => {
    const project = getModelBlock('Project');
    const task = getModelBlock('Task');
    const member = getModelBlock('ProjectMember');

    expect(project).toMatch(/@relation\("ProjectManager".*onDelete: Restrict/);
    expect(task).toMatch(/@relation\("ProjectTasks".*onDelete: Restrict/);
    expect(task).toMatch(/@relation\("TaskCreator".*onDelete: Restrict/);
    expect(task).toMatch(/@relation\("TaskAssignee".*onDelete: SetNull/);
    expect(member).toMatch(/@relation\("ProjectMembers".*onDelete: Cascade/);
    expect(member).toMatch(/@relation\("UserProjectMemberships".*onDelete: Cascade/);
  });

  it('declares the expected indexes', () => {
    expect(getModelBlock('User')).toContain('@@index([role])');
    expect(getModelBlock('Project')).toContain('@@index([managerId])');
    expect(getModelBlock('Project')).toContain('@@index([status])');
    for (const field of ['projectId', 'assigneeId', 'createdById', 'status', 'priority']) {
      expect(getModelBlock('Task')).toContain(`@@index([${field}])`);
    }
    expect(getModelBlock('ProjectMember')).toContain('@@index([userId])');
  });

  it('keeps database credentials out of schema.prisma', () => {
    expect(schema).not.toMatch(/postgresql:\/\//);
    expect(schema).not.toMatch(/postgres:\/\//);
    expect(schema).not.toMatch(/env\("DATABASE_URL"\)/);
  });
});
