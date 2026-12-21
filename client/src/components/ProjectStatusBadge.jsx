import { PROJECT_STATUS_BADGE_CLASSES, statusLabel } from '../lib/projects.js';

/** Small colored label for a project status value. */
export default function ProjectStatusBadge({ status }) {
  const tone = PROJECT_STATUS_BADGE_CLASSES[status] ?? 'bg-slate-100 text-slate-700';

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${tone}`}
    >
      {statusLabel(status)}
    </span>
  );
}
