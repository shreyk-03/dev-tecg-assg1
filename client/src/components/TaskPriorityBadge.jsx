import { TASK_PRIORITY_BADGE_CLASSES, taskPriorityLabel } from '../lib/tasks.js';

/** Small colored label for a task priority value. */
export default function TaskPriorityBadge({ priority }) {
  const tone = TASK_PRIORITY_BADGE_CLASSES[priority] ?? 'bg-slate-100 text-slate-700';

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${tone}`}
    >
      {taskPriorityLabel(priority)}
    </span>
  );
}
