import dotenv from 'dotenv';
import { defineConfig } from 'prisma/config';

// Prisma 7 does not load .env automatically. Load it here for CLI commands
// (migrate, generate, studio, validate).
dotenv.config({ quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // Read from process.env directly so `prisma generate` works during install
    // even before a local .env file exists.
    url: process.env.DATABASE_URL,
  },
});
