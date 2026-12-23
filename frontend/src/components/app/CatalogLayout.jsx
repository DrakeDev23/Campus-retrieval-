import React from 'react';
import { Outlet } from 'react-router-dom';
import { SESSION_STATUS, useCurrentUser } from '../../auth/CurrentUserProvider';
import PageLoader from '../feedback/PageLoader';
import AppLayout from './AppLayout';
import PublicLayout from './PublicLayout';

/** Catalog pages are public: signed-in users keep the app shell, visitors get the public site shell. */
export default function CatalogLayout() {
  const { status } = useCurrentUser();
  if (status === SESSION_STATUS.LOADING) return <PageLoader label="Checking your session..." />;
  if (status === SESSION_STATUS.READY) return <AppLayout />;
  return (
    <PublicLayout>
      <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <Outlet />
      </div>
    </PublicLayout>
  );
}
