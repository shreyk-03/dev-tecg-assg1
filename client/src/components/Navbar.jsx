import { Link } from 'react-router-dom';
import { KanbanSquare } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

/**
 * Top navigation for public pages.
 * Signed-in users get a link to the dashboard; guests get sign-in links.
 */
export default function Navbar() {
  const { isAuthenticated, isInitializing } = useAuth();

  return (
    <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
      <nav
        aria-label="Main navigation"
        className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8"
      >
        <Link to="/" className="flex items-center gap-2 text-slate-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <KanbanSquare className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold leading-tight sm:text-base">
            Task &amp; Team
            <span className="hidden sm:inline"> Collaboration</span>
          </span>
        </Link>

        <div className="flex items-center gap-1 sm:gap-2">
          <Link
            to="/"
            className="rounded-md px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-900"
          >
            Home
          </Link>

          {!isInitializing && isAuthenticated && (
            <Link
              to="/dashboard"
              className="rounded-md bg-slate-100 px-3 py-2 text-sm font-medium text-slate-800 transition hover:bg-slate-200"
            >
              Dashboard
            </Link>
          )}

          {!isInitializing && !isAuthenticated && (
            <>
              <Link
                to="/login"
                className="rounded-md px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-900"
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-indigo-700"
              >
                Create account
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
