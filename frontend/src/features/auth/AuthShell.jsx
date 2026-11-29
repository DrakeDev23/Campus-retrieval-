import React from 'react';
import { Link } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import Brand from '../../components/app/Brand';

export default function AuthShell({ children }) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="px-4 sm:px-6 lg:px-8 h-16 flex items-center border-b border-slate-200 bg-white">
        <Link to={ROUTES.home} className="rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
          <Brand />
        </Link>
      </header>
      <main className="flex-1 flex items-center justify-center px-4 py-12">{children}</main>
    </div>
  );
}
