import { AlertCircle, CheckCircle2 } from 'lucide-react';

/** Small message banner. "success" uses role=status, "error" uses role=alert. */
export default function Alert({ tone = 'error', children }) {
  const isSuccess = tone === 'success';
  const Icon = isSuccess ? CheckCircle2 : AlertCircle;

  return (
    <div
      role={isSuccess ? 'status' : 'alert'}
      className={`flex items-start gap-2 rounded-lg p-3 text-sm ${
        isSuccess ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'
      }`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
