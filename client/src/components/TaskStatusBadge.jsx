import { TASK_STATUS_BADGE_CLASSES, taskStatusLabel } from '../lib/tasks.js';

/** Small colored label for a task status value. */
export default function TaskStatusBadge({ status }) {
  const tone = TASK_STATUS_BADGE_CLASSES[status] ?? 'bg-slate-100 text-slate-700';

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${tone}`}
    >
      {taskStatusLabel(status)}
    </span>
  );
}
