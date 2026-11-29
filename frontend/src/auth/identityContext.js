import { createContext, useContext } from 'react';

export const IdentityContext = createContext(null);

export function useIdentity() {
  const ctx = useContext(IdentityContext);
  if (!ctx) throw new Error('useIdentity must be used inside <IdentityProvider>');
  return ctx;
}

export const IDENTITY_MODE = Object.freeze({
  CLERK: 'clerk',
  MOCK: 'mock',
  UNCONFIGURED: 'unconfigured',
});
