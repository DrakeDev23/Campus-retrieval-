import React, { useMemo } from 'react';
import { ClerkProvider, useAuth, useUser } from '@clerk/clerk-react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../api';
import { env } from '../config/env';
import { IDENTITY_MODE, IdentityContext } from './identityContext';
import { ROUTES } from '../routes/paths';

function ClerkBridge({ children }) {
  const { isLoaded, isSignedIn, userId, getToken, signOut } = useAuth();
  const { user } = useUser();

  apiClient.setTokenGetter(() => getToken());

  // Clerk stores the photo and serves it from img.clerk.com (already allowed by the Content-Security-Policy).
  // `hasImage` is false for Clerk's generated placeholder, which we replace with our own default silhouette.
  const photoUrl = user?.hasImage ? user.imageUrl : null;
  const value = useMemo(
    () => ({
      mode: IDENTITY_MODE.CLERK,
      isLoaded,
      isSignedIn: Boolean(isSignedIn),
      userId: userId ?? null,
      signOut: (options) => signOut({ redirectUrl: ROUTES.signIn, ...options }),
      profilePhoto: {
        url: photoUrl,
        canChange: Boolean(user),
        upload: async (file) => {
          await user.setProfileImage({ file });
          await user.reload();
        },
        remove: async () => {
          await user.setProfileImage({ file: null });
          await user.reload();
        },
      },
      accountSecurity: {
        canChangePassword: Boolean(user?.passwordEnabled),
        changePassword: ({ currentPassword, newPassword, signOutOfOtherSessions }) =>
          user.updatePassword({ currentPassword, newPassword, signOutOfOtherSessions }),
      },
    }),
    [isLoaded, isSignedIn, userId, signOut, user, photoUrl],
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
      afterSignOutUrl={ROUTES.signIn}
    >
      <ClerkBridge>{children}</ClerkBridge>
    </ClerkProvider>
  );
}
