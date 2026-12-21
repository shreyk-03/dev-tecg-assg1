import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    env: {
      NODE_ENV: 'test',
      PORT: '5000',
      // Placeholder values for tests only. No test connects to PostgreSQL.
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/task_team_test?schema=public',
      CLIENT_URL: 'http://localhost:5173',
      JWT_SECRET: 'test-only-jwt-secret-that-is-at-least-32-characters-long',
      JWT_EXPIRES_IN: '15m',
      BCRYPT_ROUNDS: '4',
    },
  },
});
