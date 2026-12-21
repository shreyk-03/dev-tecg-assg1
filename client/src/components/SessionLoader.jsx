import { Loader2 } from 'lucide-react';

/** Shown while the app validates a stored token with GET /api/auth/me. */
export default function SessionLoader() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-screen items-center justify-center bg-slate-50 px-4"
    >
      <p className="flex items-center gap-2 text-sm text-slate-600">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        Checking your session...
      </p>
    </div>
  );
}
