import { z } from 'zod';

// Dates accept an ISO date (YYYY-MM-DD) or an ISO 8601 date-time with a zone.
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

function isValidDateOnly(value) {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  // Reject dates that roll over, such as 2026-02-30.
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function isValidIsoDate(value) {
  if (typeof value !== 'string' || value.length === 0) {
    return false;
  }

  if (isValidDateOnly(value)) {
    return true;
  }

  if (!DATE_TIME_PATTERN.test(value)) {
    return false;
  }

  return isValidDateOnly(value.slice(0, 10)) && !Number.isNaN(Date.parse(value));
}

/**
 * Shared optional date field. Accepts an ISO date or ISO 8601 date-time,
 * rejects invalid calendar dates, and turns the text into a Date.
 * null clears a stored value. undefined leaves it unchanged.
 */
export const isoDateSchema = z
  .string({ error: 'Date must be a valid date string' })
  .trim()
  .refine(isValidIsoDate, {
    message: 'Date must be a valid ISO date (YYYY-MM-DD or ISO 8601 date-time)',
  })
  .transform((value) => new Date(value))
  .nullable()
  .optional();
