import { Link } from 'react-router-dom';
import TaskSummaryRow from './TaskSummaryRow.jsx';

/** Dashboard task section with a title, a link to the full list and task rows. */
export default function TaskSection({
  title,
  tasks,
  emptyText,
  viewTo = '/tasks',
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-slate-900">{title}</h3>
        <Link
          to={viewTo}
          aria-label={`View all ${title}`}
          className="text-xs font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
        >
          View all
        </Link>
      </div>
      {tasks.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">{emptyText}</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100">
          {tasks.map((task) => (
            <TaskSummaryRow key={task.id} task={task} />
          ))}
        </ul>
      )}
    </section>
  );
}
