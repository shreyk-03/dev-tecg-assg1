import { Link } from 'react-router-dom';
import TaskStatusBadge from './TaskStatusBadge.jsx';
import TaskPriorityBadge from './TaskPriorityBadge.jsx';
import { formatDate } from '../lib/projects.js';
import { isTaskOverdue } from '../lib/tasks.js';

/** Compact task row used in dashboard task sections. */
export default function TaskSummaryRow({ task }) {
  const overdue = isTaskOverdue(task);
  const projectName = task.project?.name ?? 'Unknown project';

  return (
    <li className="flex flex-wrap items-start justify-between gap-3 py-3">
      <div className="min-w-0">
        <Link
          to={`/tasks/${task.id}`}
          className="text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
        >
          {task.title}
        </Link>
        <p className="mt-1 text-xs text-slate-500">
          <Link
            to={`/projects/${task.projectId}`}
            className="text-slate-600 hover:text-indigo-700 hover:underline"
          >
            {projectName}
          </Link>
          {' · '}
          <span className={overdue ? 'font-medium text-red-700' : undefined}>
            {task.dueDate ? `${overdue ? 'Overdue · ' : 'Due '}${formatDate(task.dueDate)}` : 'No due date'}
          </span>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <TaskStatusBadge status={task.status} />
        <TaskPriorityBadge priority={task.priority} />
      </div>
    </li>
  );
}
