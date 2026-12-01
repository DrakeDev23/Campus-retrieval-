import React, { Suspense, lazy } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { IDENTITY_MODE, useIdentity } from '../../auth/identityContext';
import { USE_MOCKS } from '../../config/env';
import { ROUTES } from '../../routes/paths';
import AuthShell from './AuthShell';
import { safeReturnPath } from './returnPath';
import AuthLayout from './AuthLayout';
import ClerkSignInForm from './ClerkSignInForm';

const MockSignIn = USE_MOCKS ? lazy(() => import('./MockSignIn')) : null;

function NotConfigured() {
  return (
    <div className="w-full max-w-md bg-white border border-rose-200 rounded-2xl p-6">
      <h1 className="text-xl font-bold text-slate-900">Sign-in is not configured</h1>
      <p className="mt-2 text-sm text-slate-600">
        Set <code className="font-mono text-xs">VITE_CLERK_PUBLISHABLE_KEY</code> in <code className="font-mono text-xs">.env</code>, or set{' '}
        <code className="font-mono text-xs">VITE_USE_MOCKS=true</code> and run <code className="font-mono text-xs">npm run dev</code> to use test accounts against the mock API.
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
      {identity.mode === IDENTITY_MODE.MOCK && MockSignIn && (
        <Suspense fallback={null}>
          <MockSignIn {...identity.mock} />
        </Suspense>
      )}
      {identity.mode === IDENTITY_MODE.UNCONFIGURED && <NotConfigured />}
    </AuthShell>
  );
}
