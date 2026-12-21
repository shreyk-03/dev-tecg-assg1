import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { env } from './env.js';

// Prisma 7 requires a driver adapter. PrismaPg reuses the DATABASE_URL pool.
const adapter = new PrismaPg({ connectionString: env.DATABASE_URL });

/**
 * Shared Prisma client. Connections are opened lazily on the first query,
 * so the API can start (and serve /api/health) before PostgreSQL is ready.
 */
export const prisma = new PrismaClient({ adapter });
