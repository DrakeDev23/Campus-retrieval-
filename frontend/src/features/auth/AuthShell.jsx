import React from 'react';
import { ROUTES } from '../../routes/paths';
import BrandLink from '../../components/app/BrandLink';

export default function AuthShell({ children }) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="px-4 sm:px-6 lg:px-8 h-16 flex items-center border-b border-slate-200 bg-white">
        <BrandLink to={ROUTES.home} />
      </header>
      <main className="flex-1 flex items-center justify-center px-4 py-12">{children}</main>
    </div>
  );
}
