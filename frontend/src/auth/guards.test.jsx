import React from 'react';
import { screen } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../test/render.jsx';

const session = vi.hoisted(() => ({ current: {} }));
vi.mock('./CurrentUserProvider', () => ({
  SESSION_STATUS: { LOADING: 'loading', SIGNED_OUT: 'signedOut', READY: 'ready', ERROR: 'error' },
  useCurrentUser: () => session.current,
}));

const { RequireAuth } = await import('./guards.jsx');

function LoginProbe() {
  const location = useLocation();
  return <p>login:{location.state?.from || 'none'}</p>;
}

function renderProtected(route = '/browse-found-items/i1/claim') {
  return renderWithProviders(
    <Routes>
      <Route element={<RequireAuth />}>
        <Route path="/browse-found-items/:itemId/claim" element={<p>claim form</p>} />
        <Route path="/reports/new" element={<p>report form</p>} />
      </Route>
      <Route path="/login" element={<LoginProbe />} />
    </Routes>,
    { route },
  );
}

beforeEach(() => {
  session.current = {};
});

describe('RequireAuth', () => {
  it('redirects a signed-out visitor to sign in and keeps the protected return path', async () => {
    session.current = { status: 'signedOut', user: null, error: null, retry: vi.fn(), signOut: vi.fn() };
    renderProtected('/browse-found-items/i1/claim');
    expect(await screen.findByText('login:/browse-found-items/i1/claim')).toBeInTheDocument();
  });

  it('signs out an expired 401 session and redirects to sign in with the return path', async () => {
    const signOut = vi.fn().mockResolvedValue(undefined);
    session.current = { status: 'error', user: null, error: { status: 401 }, retry: vi.fn(), signOut };
    renderProtected('/reports/new?type=found');
    expect(await screen.findByText('login:/reports/new?type=found')).toBeInTheDocument();
    expect(signOut).toHaveBeenCalledWith({ redirectUrl: '/login?from=%2Freports%2Fnew%3Ftype%3Dfound' });
  });
});
