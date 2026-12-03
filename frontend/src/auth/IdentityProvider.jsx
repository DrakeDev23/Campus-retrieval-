import React, { useMemo } from 'react';
import { HAS_CLERK } from '../config/env';
import { IDENTITY_MODE, IdentityContext } from './identityContext';
import ClerkIdentityProvider from './ClerkIdentityProvider';

function UnconfiguredIdentityProvider({ children }) {
  const value = useMemo(() => ({ mode: IDENTITY_MODE.UNCONFIGURED, isLoaded: true, isSignedIn: false, signOut: async () => {} }), []);
  return <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>;
}


export default function IdentityProvider({ children }) {
  if (HAS_CLERK) return <ClerkIdentityProvider>{children}</ClerkIdentityProvider>;
  return <UnconfiguredIdentityProvider>{children}</UnconfiguredIdentityProvider>;
}
