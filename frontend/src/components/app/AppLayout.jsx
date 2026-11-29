import React, { Suspense, lazy, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { ROLE_LABEL } from '../../constants/enums';
import { USE_MOCKS } from '../../config/env';
import { NAVIGATION } from '../../routes/navigation';
import { ROUTES } from '../../routes/paths';
import Brand from './Brand';

const DevToolbar = USE_MOCKS ? lazy(() => import('./DevToolbar')) : null;

const linkClass = ({ isActive }) =>
  [
    'px-3 py-2 rounded-lg text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
    isActive ? 'font-semibold text-blue-700 bg-blue-50' : 'font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100',
  ].join(' ');

export default function AppLayout() {
  const { user, role, signOut } = useCurrentUser();
  const [menuOpen, setMenuOpen] = useState(false);
  const links = NAVIGATION[role] || [];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col">
      {DevToolbar && (
        <Suspense fallback={null}>
          <DevToolbar />
        </Suspense>
      )}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <Link to={ROUTES.appHome} className="rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
              <Brand />
            </Link>
            <nav aria-label="Main" className="hidden md:flex items-center gap-1">
              {links.map((link) => (
                <NavLink key={link.to} to={link.to} end={link.end} className={linkClass}>
                  {link.label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="hidden md:flex items-center gap-3">
            <span className="text-right leading-tight">
              <span className="block text-sm font-medium text-slate-900">{user.email}</span>
              <span className="block text-xs text-slate-500">{ROLE_LABEL[role]}</span>
            </span>
            <button
              type="button"
              onClick={signOut}
              className="px-3 py-1.5 text-xs font-semibold text-rose-600 border border-rose-200 hover:bg-rose-50 rounded-lg"
            >
              Sign out
            </button>
          </div>

          <button
            type="button"
            className="md:hidden p-2 rounded-md text-slate-600 hover:bg-slate-100"
            aria-label="Toggle navigation menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={menuOpen ? 'M6 18L18 6M6 6l12 12' : 'M4 6h16M4 12h16M4 18h16'} />
            </svg>
          </button>
        </div>

        {menuOpen && (
          <div className="md:hidden border-t border-slate-200 px-4 py-3 space-y-1">
            {links.map((link) => (
              <NavLink key={link.to} to={link.to} end={link.end} className={linkClass} onClick={() => setMenuOpen(false)}>
                <span className="block">{link.label}</span>
              </NavLink>
            ))}
            <div className="pt-3 mt-2 border-t border-slate-100 flex items-center justify-between">
              <span className="text-sm text-slate-700">
                {user.email} · {ROLE_LABEL[role]}
              </span>
              <button type="button" onClick={signOut} className="text-xs font-semibold text-rose-600">
                Sign out
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Outlet />
      </main>
    </div>
  );
}
