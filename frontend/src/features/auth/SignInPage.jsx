import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { IDENTITY_MODE, useIdentity } from '../../auth/identityContext';
import { ROUTES } from '../../routes/paths';
import AuthShell from './AuthShell';
import { safeReturnPath } from './returnPath';
import AuthLayout from './AuthLayout';
import ClerkSignInForm from './ClerkSignInForm';
import NotConfigured from './NotConfigured';

export default function SignInPage() {
  const identity = useIdentity();
  const location = useLocation();
  const returnTo = safeReturnPath(location.state?.from ?? new URLSearchParams(location.search).get('from'));

  if (identity.isLoaded && identity.isSignedIn) {
    return <Navigate to={ROUTES.appHome} replace state={returnTo ? { from: returnTo } : undefined} />;
  }

  if (identity.mode === IDENTITY_MODE.CLERK) {
    return (
      <AuthLayout title="Sign In">
        <ClerkSignInForm />
      </AuthLayout>
    );
  }

  return (
    <AuthShell>
      <NotConfigured />
    </AuthShell>
  );
}
