import { Link } from 'react-router-dom';
import { KanbanSquare } from 'lucide-react';

/** Centered card layout used by the login and registration pages. */
export default function AuthCard({ title, subtitle, children }) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center px-4 py-3 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2 text-slate-900">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <KanbanSquare className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-sm font-semibold leading-tight sm:text-base">
              Task &amp; Team
              <span className="hidden sm:inline"> Collaboration</span>
            </span>
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <p className="mx-auto max-w-6xl px-4 py-5 text-center text-xs text-slate-500 sm:px-6 sm:text-left lg:px-8">
          Task &amp; Team Collaboration Management System
        </p>
      </footer>
    </div>
  );
}
