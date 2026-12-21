/**
 * Shared project constants, display helpers, UI permission checks and form
 * validation. The backend stays the source of truth for permissions and rules.
 */

export const PROJECT_STATUSES = ['PLANNING', 'ACTIVE', 'COMPLETED', 'ON_HOLD'];

export const PROJECT_STATUS_LABELS = {
  PLANNING: 'Planning',
  ACTIVE: 'Active',
  COMPLETED: 'Completed',
  ON_HOLD: 'On hold',
};

export const PROJECT_STATUS_BADGE_CLASSES = {
  PLANNING: 'bg-slate-100 text-slate-700',
  ACTIVE: 'bg-emerald-50 text-emerald-700',
  COMPLETED: 'bg-indigo-50 text-indigo-700',
  ON_HOLD: 'bg-amber-50 text-amber-800',
};

export const PROJECT_SORT_OPTIONS = [
  { value: 'createdAt', label: 'Newest created' },
  { value: 'name', label: 'Name' },
  { value: 'status', label: 'Status' },
  { value: 'endDate', label: 'End date' },
];

export const SORT_ORDER_OPTIONS = [
  { value: 'desc', label: 'Descending' },
  { value: 'asc', label: 'Ascending' },
];

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isUuid(value) {
  return UUID_PATTERN.test(String(value ?? '').trim());
}

export function statusLabel(status) {
  return PROJECT_STATUS_LABELS[status] ?? status ?? 'Unknown';
}

/** Formats an API date for display. UTC keeps date-only values on the same day. */
export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/** Converts an API date value to the YYYY-MM-DD value used by date inputs. */
export function toDateInputValue(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

// UI-only permission checks. The backend checks every request again.

export function canCreateProject(user) {
  return user?.role === 'ADMIN' || user?.role === 'MANAGER';
}

export function canManageProject(user, project) {
  if (!user || !project) return false;
  if (user.role === 'ADMIN') return true;
  return user.role === 'MANAGER' && project.managerId === user.id;
}

function isValidDateInput(value) {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Checks project form values against the backend rules in
 * server/src/validators/project.validator.js.
 */
export function validateProjectForm(values, { requireManagerId = false } = {}) {
  const errors = {};

  const name = String(values.name ?? '').trim();
  if (!name) {
    errors.name = 'Project name is required';
  } else if (name.length < 2) {
    errors.name = 'Project name must be at least 2 characters';
  } else if (name.length > 150) {
    errors.name = 'Project name must be at most 150 characters';
  }

  if (String(values.description ?? '').trim().length > 2000) {
    errors.description = 'Description must be at most 2000 characters';
  }

  if (!PROJECT_STATUSES.includes(values.status)) {
    errors.status = `Status must be one of: ${PROJECT_STATUSES.join(', ')}`;
  }

  const startDate = String(values.startDate ?? '').trim();
  const endDate = String(values.endDate ?? '').trim();
  if (startDate && !isValidDateInput(startDate)) {
    errors.startDate = 'Start date must be a valid date';
  }
  if (endDate && !isValidDateInput(endDate)) {
    errors.endDate = 'End date must be a valid date';
  }
  if (!errors.startDate && !errors.endDate && startDate && endDate && endDate < startDate) {
    errors.endDate = 'End date cannot be earlier than start date';
  }

  if (requireManagerId && !isUuid(values.managerId)) {
    errors.managerId = 'Select a manager';
  }

  return errors;
}

/**
 * Builds the request body for create and update.
 * Empty optional fields are sent as null, which clears the stored value.
 * managerId is sent only when the caller is allowed to choose the manager.
 */
export function buildProjectPayload(values, { includeManagerId = false } = {}) {
  const description = String(values.description ?? '').trim();
  const payload = {
    name: String(values.name ?? '').trim(),
    description: description || null,
    status: values.status,
    startDate: String(values.startDate ?? '').trim() || null,
    endDate: String(values.endDate ?? '').trim() || null,
  };

  if (includeManagerId) {
    payload.managerId = values.managerId;
  }

  return payload;
}
