import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, RefreshCw, Server } from 'lucide-react';
import { getHealth } from '../api/health.js';

/**
 * Shows the live result of GET /api/health.
 * This confirms the frontend and backend can communicate over HTTP.
 */
export default function ApiStatusCard() {
  const [state, setState] = useState({ phase: 'loading', data: null, error: null });

  const checkHealth = useCallback(async () => {
    setState({ phase: 'loading', data: null, error: null });
    try {
      const data = await getHealth();
      setState({ phase: 'success', data, error: null });
    } catch (error) {
      setState({ phase: 'error', data: null, error: error.message });
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  const isLoading = state.phase === 'loading';

  return (
    <section
      aria-label="Backend connection status"
      className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
            <Server className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-slate-900">Backend connection</h2>
            <p className="text-sm text-slate-500">Live result from GET /api/health</p>
          </div>
        </div>

        <button
          type="button"
          onClick={checkHealth}
          disabled={isLoading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Check again
        </button>
      </div>

      <div className="mt-5" role="status" aria-live="polite">
        {isLoading && (
          <p className="flex items-center gap-2 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Checking the backend...
          </p>
        )}

        {state.phase === 'success' && (
          <div className="flex items-start gap-2 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-medium">{state.data.message}</p>
              <p className="mt-1 text-emerald-700">
                Environment: {state.data.environment} · Uptime: {Math.floor(state.data.uptime)}s
              </p>
            </div>
          </div>
        )}

        {state.phase === 'error' && (
          <div className="flex items-start gap-2 rounded-lg bg-red-50 p-4 text-sm text-red-800">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-medium">Backend is not reachable</p>
              <p className="mt-1 text-red-700">{state.error}</p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
