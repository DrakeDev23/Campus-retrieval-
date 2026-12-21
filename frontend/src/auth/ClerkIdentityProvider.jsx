import React, { useMemo } from 'react';
import { ClerkProvider, useAuth } from '@clerk/clerk-react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../api';
import { env } from '../config/env';
import { IDENTITY_MODE, IdentityContext } from './identityContext';
import { ROUTES } from '../routes/paths';

function ClerkBridge({ children }) {
  const { isLoaded, isSignedIn, getToken, signOut } = useAuth();

  apiClient.setTokenGetter(() => getToken());

  const value = useMemo(
    () => ({
      mode: IDENTITY_MODE.CLERK,
      isLoaded,
      isSignedIn: Boolean(isSignedIn),
      signOut: (options) => signOut({ redirectUrl: ROUTES.home, ...options }),
    }),
    [isLoaded, isSignedIn, signOut],
  );

  return <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>;
}

export default function ClerkIdentityProvider({ children }) {
  const navigate = useNavigate();
  return (
    <ClerkProvider
      publishableKey={env.clerkPublishableKey}
      routerPush={(to) => navigate(to)}
      routerReplace={(to) => navigate(to, { replace: true })}
      signInUrl={ROUTES.signIn}
      signUpUrl={ROUTES.signUp}
      signInFallbackRedirectUrl={ROUTES.appHome}
      signUpFallbackRedirectUrl={ROUTES.appHome}
      afterSignOutUrl={ROUTES.home}
    >
      <ClerkBridge>{children}</ClerkBridge>
    </ClerkProvider>
  );
}
