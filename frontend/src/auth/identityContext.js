import { createContext, useContext } from 'react';

export const IdentityContext = createContext(null);

export function useIdentity() {
  const ctx = useContext(IdentityContext);
  if (!ctx) throw new Error('useIdentity must be used inside <IdentityProvider>');
  return ctx;
}

export const IDENTITY_MODE = Object.freeze({
  CLERK: 'clerk',
  UNCONFIGURED: 'unconfigured',
});

const NO_PROFILE_PHOTO = Object.freeze({
  url: null,
  canChange: false,
  upload: async () => {
    throw new Error('Profile photos are not available here.');
  },
  remove: async () => {},
});

/**
 * The signed-in person's own profile photo, kept by Clerk. `url` is null when they have not uploaded one (the UI
 * then shows the default silhouette). Safe to call outside a provider, and with providers that have no photo
 * support (tests, unconfigured): it then reports no photo and `canChange: false`.
 */
export function useProfilePhoto() {
  const ctx = useContext(IdentityContext);
  return ctx?.profilePhoto || NO_PROFILE_PHOTO;
}

const NO_PASSWORD_CHANGE = Object.freeze({
  canChangePassword: false,
  changePassword: async () => {
    throw new Error('Password changes are not available here.');
  },
});

/** Change the signed-in person's password through Clerk. `canChangePassword` is false outside Clerk and for
 * accounts without a password. */
export function useAccountSecurity() {
  const ctx = useContext(IdentityContext);
  return ctx?.accountSecurity || NO_PASSWORD_CHANGE;
}
