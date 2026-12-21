import { z } from 'zod';

// Shared email rule: trim, lower-case, then validate the format.
const emailSchema = z
  .string({ error: 'Email is required' })
  .trim()
  .toLowerCase()
  .min(1, 'Email is required')
  .max(255, 'Email must be at most 255 characters')
  .pipe(z.email('Enter a valid email address'));

// bcrypt only uses the first 72 bytes of a password, so longer values are rejected.
const newPasswordSchema = z
  .string({ error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, {
    message: 'Password must be at most 72 bytes',
  })
  .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), {
    message: 'Password must contain at least one letter and one number',
  });

/**
 * POST /api/auth/register body.
 * Unknown fields (for example "role") are stripped, so a public caller can
 * never choose a role. The service always assigns TEAM_MEMBER.
 */
export const registerSchema = z.object({
  name: z
    .string({ error: 'Name is required' })
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(120, 'Name must be at most 120 characters'),
  email: emailSchema,
  password: newPasswordSchema,
});

/**
 * POST /api/auth/login body.
 * The password rule is relaxed here: only presence is checked, so old or
 * weak passwords still reach the bcrypt comparison and get a generic error.
 */
export const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string({ error: 'Password is required' })
    .min(1, 'Password is required')
    .max(200, 'Password is too long'),
});
