import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { IDENTITY_MODE, useIdentity } from '../../auth/identityContext';
import { ROUTES } from '../../routes/paths';
import AuthLayout from './AuthLayout';
import ClerkSignUpForm from './ClerkSignUpForm';
import { safeReturnPath } from './returnPath';

export default function SignUpPage() {
  const identity = useIdentity();
  const location = useLocation();
  const returnTo = safeReturnPath(location.state?.from ?? new URLSearchParams(location.search).get('from'));

  if (identity.mode !== IDENTITY_MODE.CLERK) return <Navigate to={ROUTES.signIn} replace state={location.state} />;
  if (identity.isLoaded && identity.isSignedIn) {
    return <Navigate to={ROUTES.appHome} replace state={returnTo ? { from: returnTo } : undefined} />;
  }

  return (
    <AuthLayout title="Register">
      <ClerkSignUpForm />
    </AuthLayout>
  );
}
