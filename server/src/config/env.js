import dotenv from 'dotenv';
import { z } from 'zod';

// Load variables from server/.env (if the file exists).
dotenv.config({ quiet: true });

// Treat empty strings (for example PORT= in a shell) as "not set".
const emptyToUndefined = (value) => (value === '' ? undefined : value);

const envSchema = z.object({
  NODE_ENV: z.preprocess(
    emptyToUndefined,
    z.enum(['development', 'test', 'production']).default('development'),
  ),
  PORT: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(65535).default(5000),
  ),
  DATABASE_URL: z
    .string({ error: 'DATABASE_URL is required' })
    .min(1, 'DATABASE_URL is required')
    .refine(
      (value) => value.startsWith('postgresql://') || value.startsWith('postgres://'),
      'DATABASE_URL must be a PostgreSQL connection string (postgresql://...)',
    ),
  CLIENT_URL: z.preprocess(
    emptyToUndefined,
    z.url().default('http://localhost:5173'),
  ),
  JWT_SECRET: z.preprocess(
    emptyToUndefined,
    z
      .string({ error: 'JWT_SECRET is required' })
      .min(32, 'JWT_SECRET must be at least 32 characters long'),
  ),
  JWT_EXPIRES_IN: z.preprocess(
    emptyToUndefined,
    z.string().default('1h'),
  ),
  BCRYPT_ROUNDS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(4).max(15).default(12),
  ),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
    .join('\n');
  console.error(`Invalid environment configuration:\n${details}`);
  process.exit(1);
}

/**
 * Validated, typed environment configuration.
 * Import this object instead of reading process.env directly.
 */
export const env = Object.freeze(parsed.data);
