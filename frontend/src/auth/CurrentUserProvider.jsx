import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getCurrentUser } from '../api/services/authService';
import { queryKeys } from '../api/queryKeys';
import { ROLE } from '../constants/enums';
import { useIdentity } from './identityContext';

const CurrentUserContext = createContext(null);

export const SESSION_STATUS = Object.freeze({
  LOADING: 'loading',
  SIGNED_OUT: 'signedOut',
  READY: 'ready',
  ERROR: 'error',
});

export function CurrentUserProvider({ children }) {
  const identity = useIdentity();
  const queryClient = useQueryClient();
  const enabled = identity.isLoaded && identity.isSignedIn;

  const meQuery = useQuery({
    queryKey: queryKeys.currentUser,
    queryFn: ({ signal }) => getCurrentUser({ signal }),
    enabled,
    staleTime: 5 * 60 * 1000,
  });

  // The session can also end or change without our signOut: it expires, or another tab signs out and someone else
  // signs in. Drop everything the previous account loaded, so the next person on this browser never sees it.
  const userId = identity.userId ?? null;
  const previousUserId = useRef(userId);
  useEffect(() => {
    if (!identity.isLoaded) return;
    const previous = previousUserId.current;
    previousUserId.current = userId;
    if (previous && previous !== userId) queryClient.resetQueries();
  }, [identity.isLoaded, userId, queryClient]);
  // Until that reset has run, the cached profile can still be the previous account's.
  const isOtherAccount = Boolean(userId && meQuery.data?.clerk_user_id && meQuery.data.clerk_user_id !== userId);

  // `options` (e.g. { redirectUrl }) is passed to the identity provider; the default leaves for the sign-in page.
  const signOut = useCallback(async (options) => {
    // Used directly as a click handler in places, so ignore anything that is not an options object.
    await identity.signOut(options && typeof options === 'object' && 'redirectUrl' in options ? options : undefined);
    queryClient.clear();
  }, [identity, queryClient]);

  const value = useMemo(() => {
    let status;
    if (!identity.isLoaded) status = SESSION_STATUS.LOADING;
    else if (!identity.isSignedIn) status = SESSION_STATUS.SIGNED_OUT;
    else if (meQuery.isPending || isOtherAccount) status = SESSION_STATUS.LOADING;
    else if (meQuery.isError) status = SESSION_STATUS.ERROR;
    else status = SESSION_STATUS.READY;

    const user = status === SESSION_STATUS.READY ? meQuery.data : null;
    return {
      status,
      user,
      role: user?.role ?? null,
      isAdmin: user?.role === ROLE.ADMINISTRATOR,
      isStudent: user?.role === ROLE.STUDENT,
      error: status === SESSION_STATUS.ERROR ? meQuery.error : null,
      retry: meQuery.refetch,
      identityMode: identity.mode,
      signOut,
    };
  }, [identity.isLoaded, identity.isSignedIn, identity.mode, isOtherAccount, meQuery, signOut]);

  return <CurrentUserContext.Provider value={value}>{children}</CurrentUserContext.Provider>;
}

export function useCurrentUser() {
  const ctx = useContext(CurrentUserContext);
  if (!ctx) throw new Error('useCurrentUser must be used inside <CurrentUserProvider>');
  return ctx;
}
