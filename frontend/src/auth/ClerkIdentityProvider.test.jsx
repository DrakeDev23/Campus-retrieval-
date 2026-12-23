import React from 'react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../test/render.jsx';

const h = vi.hoisted(() => ({
  signOut: vi.fn(),
  providerProps: null,
}));

vi.mock('@clerk/clerk-react', () => ({
  ClerkProvider: (props) => {
    h.providerProps = props;
    return <>{props.children}</>;
  },
  useAuth: () => ({
    isLoaded: true,
    isSignedIn: true,
    getToken: vi.fn(),
    signOut: h.signOut,
  }),
  useUser: () => ({ user: { hasImage: false, passwordEnabled: false } }),
}));

const { default: ClerkIdentityProvider } = await import('./ClerkIdentityProvider.jsx');
const { useIdentity } = await import('./identityContext.js');

function Probe() {
  const identity = useIdentity();
  return (
    <div>
      <button type="button" onClick={() => identity.signOut()}>
        Sign out
      </button>
      <button type="button" onClick={() => identity.signOut({ redirectUrl: '/admin/login' })}>
        Admin sign out
      </button>
    </div>
  );
}

describe('ClerkIdentityProvider sign out', () => {
  it('goes to the sign-in page by default and lets callers override the destination', async () => {
    h.signOut.mockReset();
    const user = userEvent.setup();
    renderWithProviders(
      <ClerkIdentityProvider>
        <Probe />
      </ClerkIdentityProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(h.signOut).toHaveBeenCalledWith({ redirectUrl: '/login' }));
    expect(h.providerProps.afterSignOutUrl).toBe('/login');

    await user.click(screen.getByRole('button', { name: 'Admin sign out' }));
    await waitFor(() => expect(h.signOut).toHaveBeenLastCalledWith({ redirectUrl: '/admin/login' }));
  });
});
