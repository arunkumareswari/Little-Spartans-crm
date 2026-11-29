import type { ReactNode } from 'react';

/** Centered card used by every signed-out screen (login, invite, reset). */
export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-brand-50 px-4 py-10">
      <img src="/logo.png" alt="Little Spartans" width={240} height={80} fetchPriority="high" className="mb-8 h-20 w-auto" />
      <main className="w-full max-w-sm rounded-3xl border border-brand-100 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle && <p className="mt-1 text-slate-600">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </main>
      <div className="mt-6 text-sm text-slate-600">{footer ?? 'Trouble signing in? Contact the academy office.'}</div>
    </div>
  );
}

export function FormError({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
      {message}
    </p>
  );
}
