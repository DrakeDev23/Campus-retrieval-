import React, { useEffect } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import BrandedBackground from '../../components/app/BrandedBackground';
import BrandLink from '../../components/app/BrandLink';
import { ArrowLeft, Lock } from './ui/icons';
import { catalogBackPath } from './returnPath';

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

export default function AuthLayout({ title, children, showModeTabs = true, footerNote = 'University community members only.' }) {
  const location = useLocation();
  const from = location.state?.from ?? new URLSearchParams(location.search).get('from');
  const carry = from ? { from } : undefined;
  const back = catalogBackPath(from);
  const backTo = back?.to ?? ROUTES.home;
  const backLabel = back?.label ?? 'Back to Landing Page';

  useEffect(() => {
    document.title = `${title} | Campus Retrieval`;
  }, [title]);

  return (
    <BrandedBackground className="min-h-screen flex items-center justify-center px-4 py-10 sm:py-14" fade={false}>
      <div className="w-full max-w-md">
        <Link
          to={backTo}
          className="group mb-5 inline-flex items-center gap-2 rounded-lg text-sm font-medium text-blue-700 transition hover:text-blue-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          aria-label={backLabel}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-200 bg-white shadow-sm transition group-hover:bg-blue-50">
            <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
          </span>
          <span>{backLabel}</span>
        </Link>

        <div className="rounded-3xl bg-white/90 backdrop-blur-md shadow-2xl border border-blue-100 px-6 py-8 sm:px-10 sm:py-10">
          <BrandLink to={ROUTES.home} size="lg" className="mb-7 flex items-center justify-center" />

          {showModeTabs && (
          <nav aria-label="Authentication mode" className="mb-8 grid grid-cols-2 gap-1 rounded-xl border border-blue-100 bg-blue-50/60 p-1">
            {TABS.map(({ to, label }) => (
              <NavLink
                key={to}
                to={to}
                state={carry}
                replace
                className={({ isActive }) =>
                  `relative rounded-lg px-4 py-2 text-center text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    isActive ? 'bg-white text-blue-700 shadow-sm ring-1 ring-blue-100' : 'text-slate-500 hover:text-slate-800'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {label}
                    {isActive && <span className="absolute inset-x-4 bottom-0 h-0.5 rounded-full bg-blue-600" aria-hidden="true" />}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
          )}

          {children}

          <p className="mt-8 flex items-center justify-center gap-2 border-t border-blue-100 pt-5 text-xs text-slate-500">
            <Lock className="h-4 w-4 text-blue-700" />
            {footerNote}
          </p>
        </div>
      </div>
    </BrandedBackground>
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
        className="rounded font-semibold text-blue-700 underline decoration-blue-300 decoration-2 underline-offset-4 hover:text-blue-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
      >
        {label}
      </Link>
    </p>
  );
}
