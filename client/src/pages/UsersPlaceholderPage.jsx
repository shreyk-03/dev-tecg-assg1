import { Users } from 'lucide-react';

export default function UsersPlaceholderPage() {
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Users</h1>
        <p className="mt-2 text-sm text-slate-600">
          User management is available to admins only.
        </p>
      </div>
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
          <Users className="h-6 w-6" aria-hidden="true" />
        </span>
        <h2 className="mt-4 text-base font-semibold text-slate-900">User page placeholder</h2>
        <p className="mt-1 text-sm text-slate-600">
          The admin user list is not built yet. The admin user read API is available.
        </p>
      </div>
    </section>
  );
}
