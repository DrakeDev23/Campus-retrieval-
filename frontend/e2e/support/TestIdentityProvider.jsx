


import React, { useCallback, useMemo, useState } from 'react';
import { apiClient } from '../../src/api';
import { IDENTITY_MODE, IdentityContext } from '../../src/auth/identityContext';

export const STORAGE_KEY = 'campus-retrieval:e2e-identity';

function read() {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export default function TestIdentityProvider({ children }) {
  const [clerkUserId, setClerkUserId] = useState(read);
  apiClient.setTokenGetter(async () => (clerkUserId ? `test:${clerkUserId}` : null));

  const signOut = useCallback(async () => {
    window.sessionStorage.removeItem(STORAGE_KEY);
    setClerkUserId(null);
  }, []);

  const value = useMemo(
    () => ({ mode: IDENTITY_MODE.UNCONFIGURED, isLoaded: true, isSignedIn: Boolean(clerkUserId), signOut }),
    [clerkUserId, signOut],
  );
  return <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>;
}
