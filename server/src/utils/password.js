import bcrypt from 'bcrypt';
import { env } from '../config/env.js';

/**
 * Hashes a plain-text password with bcrypt.
 * The cost factor comes from BCRYPT_ROUNDS (default 12).
 */
export function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, env.BCRYPT_ROUNDS);
}

/**
 * Compares a plain-text password with a stored bcrypt hash.
 * bcrypt.compare is constant-time and handles the salt from the hash.
 */
export function verifyPassword(plainPassword, passwordHash) {
  return bcrypt.compare(plainPassword, passwordHash);
}
