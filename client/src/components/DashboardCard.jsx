/**
 * Summary card for the dashboard.
 * A loading request and an unavailable value are shown as text, not as zero.
 */
export default function DashboardCard({ label, value, note = '', status = 'ready' }) {
  const isLoading = status === 'loading';
  const unavailable = status === 'unavailable';

  return (
    <article
      aria-label={label}
      aria-busy={isLoading ? 'true' : undefined}
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-slate-900">
        {isLoading ? 'Loading...' : unavailable ? 'Unavailable' : value}
      </p>
      {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}
    </article>
  );
}
