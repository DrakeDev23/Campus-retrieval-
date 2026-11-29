import React, { Suspense, lazy, useMemo } from 'react';
import { HAS_CLERK, USE_MOCKS } from '../config/env';
import { IDENTITY_MODE, IdentityContext } from './identityContext';
import ClerkIdentityProvider from './ClerkIdentityProvider';
import PageLoader from '../components/feedback/PageLoader';

const MockIdentityProvider = USE_MOCKS ? lazy(() => import('./MockIdentityProvider')) : null;

function UnconfiguredIdentityProvider({ children }) {
  const value = useMemo(
    () => ({ mode: IDENTITY_MODE.UNCONFIGURED, isLoaded: true, isSignedIn: false, signOut: async () => {} }),
    [],
  );
  return <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>;
}

export default function IdentityProvider({ children }) {
  if (HAS_CLERK) return <ClerkIdentityProvider>{children}</ClerkIdentityProvider>;
  if (MockIdentityProvider) {
    return (
      <Suspense fallback={<PageLoader label="Loading mock session..." />}>
        <MockIdentityProvider>{children}</MockIdentityProvider>
      </Suspense>
    );
  }
  return <UnconfiguredIdentityProvider>{children}</UnconfiguredIdentityProvider>;
}
