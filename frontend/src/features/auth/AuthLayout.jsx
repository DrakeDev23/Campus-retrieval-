import React, { useEffect } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import BrandPanel from './ui/BrandPanel';
import { ArrowLeft, Lock, Search } from './ui/icons';

const TABS = [
  { to: ROUTES.signIn, label: 'Sign In' },
  { to: ROUTES.signUp, label: 'Register' },
];

export function AlertBox({ children, tone = 'error' }) {
  const styles =
    tone === 'error' ? 'border-red-200 bg-red-50 text-red-800' : tone === 'info' ? 'border-blue-200 bg-blue-50 text-blue-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900';
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`mb-5 rounded-lg border px-3.5 py-3 text-sm ${styles}`}>
      {children}
    </div>
  );
}

export default function AuthLayout({ title, children }) {
  const location = useLocation();
  const carry = location.state?.from ? { from: location.state.from } : undefined;

  useEffect(() => {
    document.title = `${title} | Campus Retrieval`;
  }, [title]);

  return (
    <main className="min-h-screen bg-white">
      <div className="flex min-h-screen w-full flex-col lg:flex-row">
        <BrandPanel />

        <section className="flex flex-1 flex-col justify-center overflow-y-auto px-6 py-10 sm:px-10 lg:px-16 lg:py-12">
          <div className="mx-auto w-full max-w-md">
            <div className="mb-6">
              <Link
                to={ROUTES.home}
                className="group inline-flex items-center gap-2 rounded-lg text-sm font-medium text-slate-600 transition hover:text-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                aria-label="Back to landing page"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 shadow-sm transition group-hover:border-blue-300 group-hover:bg-blue-50 group-hover:text-blue-700">
                  <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
                </span>
                <span>Back to Landing Page</span>
              </Link>
            </div>

            <Link to={ROUTES.home} className="mb-8 flex items-center justify-center gap-2.5 md:hidden">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-700 text-yellow-400">
                <Search className="h-5 w-5" />
              </span>
              <span className="text-lg font-bold tracking-tight text-slate-900">
                Campus<span className="text-blue-700">Retrieval</span>
              </span>
            </Link>

            <nav aria-label="Authentication mode" className="mb-8 grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
              {TABS.map(({ to, label }) => (
                <NavLink
                  key={to}
                  to={to}
                  state={carry}
                  replace
                  className={({ isActive }) =>
                    `relative rounded-lg px-4 py-2 text-center text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isActive ? 'bg-white text-blue-800 shadow-sm ring-1 ring-slate-200' : 'text-slate-500 hover:text-slate-800'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {label}
                      {isActive && <span className="absolute inset-x-4 bottom-0 h-0.5 rounded-full bg-yellow-400" aria-hidden="true" />}
                    </>
                  )}
                </NavLink>
              ))}
            </nav>

            {children}

            <p className="mt-8 flex items-center justify-center gap-2 border-t border-slate-100 pt-5 text-xs text-slate-500">
              <Lock className="h-4 w-4 text-blue-700" />
              University community members only.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}

export function SwitchLink({ to, prompt, label }) {
  const location = useLocation();
  return (
    <p className="mt-8 text-center text-sm text-slate-600">
      {prompt}{' '}
      <Link
        to={to}
        replace
        state={location.state?.from ? { from: location.state.from } : undefined}
        className="rounded font-semibold text-blue-700 underline decoration-yellow-400 decoration-2 underline-offset-4 hover:text-blue-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
      >
        {label}
      </Link>
    </p>
  );
}
