import { FolderKanban, ListChecks, ShieldCheck } from 'lucide-react';
import ApiStatusCard from '../components/ApiStatusCard.jsx';

const plannedModules = [
  {
    icon: FolderKanban,
    title: 'Projects',
    description: 'Create projects and keep related work in one place.',
  },
  {
    icon: ListChecks,
    title: 'Tasks',
    description: 'Assign tasks to team members and track progress.',
  },
  {
    icon: ShieldCheck,
    title: 'Role-based dashboards',
    description: 'Give each role a clear view of the work that matters to it.',
  },
];

export default function HomePage() {
  return (
    <div className="space-y-12">
      <section className="max-w-3xl">
        <p className="text-sm font-semibold uppercase tracking-wide text-indigo-600">
          Full-stack project · Initial setup
        </p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-5xl">
          Task &amp; Team Collaboration Management System
        </h1>
        <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">
          Manage projects, assign tasks, track progress and give each role the dashboard it
          needs. Create an account or sign in to open your workspace. Project and task
          pages will arrive in the next phases.
        </p>
      </section>

      <section aria-label="Planned modules" className="grid gap-4 sm:grid-cols-3">
        {plannedModules.map(({ icon: Icon, title, description }) => (
          <article
            key={title}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-base font-semibold text-slate-900">{title}</h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">{description}</p>
          </article>
        ))}
      </section>

      <ApiStatusCard />
    </div>
  );
}
