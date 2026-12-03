import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { IDENTITY_MODE, useIdentity } from '../../auth/identityContext';
import { ROUTES } from '../../routes/paths';
import AuthShell from './AuthShell';
import { safeReturnPath } from './returnPath';
import AuthLayout from './AuthLayout';
import ClerkSignInForm from './ClerkSignInForm';

function NotConfigured() {
  return (
    <div className="w-full max-w-md bg-white border border-rose-200 rounded-2xl p-6">
      <h1 className="text-xl font-bold text-slate-900">Sign-in is not configured</h1>
      <p className="mt-2 text-sm text-slate-600">
        This build has no Clerk publishable key. Set <code className="font-mono text-xs">VITE_CLERK_PUBLISHABLE_KEY</code> and rebuild the
        frontend.
      </p>
    </div>
  );
}

export default function SignInPage() {
  const identity = useIdentity();
  const location = useLocation();
  const returnTo = safeReturnPath(location.state?.from);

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
