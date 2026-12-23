import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { IdentityContext } from './identityContext';

const h = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock('../api/services/authService', () => ({ getCurrentUser: h.getCurrentUser }));

const { CurrentUserProvider, useCurrentUser } = await import('./CurrentUserProvider.jsx');

const profile = (id, role) => ({ id, clerk_user_id: id, role, is_active: true });
const identity = (userId) => ({ mode: 'clerk', isLoaded: true, isSignedIn: Boolean(userId), userId, signOut: vi.fn() });

const seen = [];
function Probe() {
  const { status, user } = useCurrentUser();
  seen.push(user?.id ?? null);
  return <p>{`${status}:${user?.id ?? 'none'}`}</p>;
}

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (userId) => (
    <QueryClientProvider client={client}>
      <IdentityContext.Provider value={identity(userId)}>
        <CurrentUserProvider>
          <Probe />
        </CurrentUserProvider>
      </IdentityContext.Provider>
    </QueryClientProvider>
  );
  return { client, tree };
}

describe('CurrentUserProvider account changes', () => {
  it('drops the previous account data when the session ends outside our sign-out', async () => {
    h.getCurrentUser.mockResolvedValue(profile('alice', 'administrator'));
    const { client, tree } = setup();
    const { rerender } = render(tree('alice'));
    await screen.findByText('ready:alice');
    client.setQueryData(['users', 'list', {}], ['private']);

    rerender(tree(null));
    await screen.findByText('signedOut:none');
    await waitFor(() => expect(client.getQueryData(['users', 'list', {}])).toBeUndefined());
    expect(client.getQueryData(['auth', 'me'])).toBeUndefined();
  });

  it('never shows the previous account to the next one', async () => {
    h.getCurrentUser.mockResolvedValue(profile('alice', 'administrator'));
    const { client, tree } = setup();
    const { rerender } = render(tree('alice'));
    await screen.findByText('ready:alice');
    client.setQueryData(['users', 'list', {}], ['private']);

    h.getCurrentUser.mockResolvedValue(profile('bob', 'student'));
    seen.length = 0;
    await act(async () => rerender(tree('bob')));
    await screen.findByText('ready:bob');
    expect(seen).not.toContain('alice');
    expect(client.getQueryData(['users', 'list', {}])).toBeUndefined();
  });
});
