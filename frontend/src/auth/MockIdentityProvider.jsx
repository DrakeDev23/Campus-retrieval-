import React, { useCallback, useMemo, useState } from 'react';
import { apiClient } from '../api';
import { listMockAccounts } from '../api/mock/db';
import { mockTokenFor } from '../api/mock/identity';
import { IDENTITY_MODE, IdentityContext } from './identityContext';

const SESSION_KEY = 'campus-retrieval:mock-session';

function readSession() {
  try {
    return window.sessionStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export default function MockIdentityProvider({ children }) {
  const [userId, setUserId] = useState(readSession);

  apiClient.setTokenGetter(async () => (userId ? mockTokenFor(userId) : null));

  const signInAs = useCallback((id) => {
    window.sessionStorage.setItem(SESSION_KEY, id);
    setUserId(id);
  }, []);

  const signOut = useCallback(async () => {
    window.sessionStorage.removeItem(SESSION_KEY);
    setUserId(null);
  }, []);

  const value = useMemo(
    () => ({
      mode: IDENTITY_MODE.MOCK,
      isLoaded: true,
      isSignedIn: Boolean(userId),
      signOut,
      mock: { accounts: listMockAccounts(), signInAs },
    }),
    [userId, signOut, signInAs],
  );

  return <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>;
}
