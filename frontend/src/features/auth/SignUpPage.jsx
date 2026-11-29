import React from 'react';
import { Navigate } from 'react-router-dom';
import { SignUp } from '@clerk/clerk-react';
import { IDENTITY_MODE, useIdentity } from '../../auth/identityContext';
import { ROUTES } from '../../routes/paths';
import AuthShell from './AuthShell';

export default function SignUpPage() {
  const identity = useIdentity();

  if (identity.mode !== IDENTITY_MODE.CLERK) return <Navigate to={ROUTES.signIn} replace />;
  if (identity.isLoaded && identity.isSignedIn) return <Navigate to={ROUTES.appHome} replace />;

  return (
    <AuthShell>
      <SignUp routing="path" path={ROUTES.signUp} signInUrl={ROUTES.signIn} fallbackRedirectUrl={ROUTES.appHome} />
    </AuthShell>
  );
}
