import React, { useMemo } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IDENTITY_MODE, IdentityContext } from '../../auth/identityContext';
import { ROUTES } from '../../routes/paths';
import AdminInvitePage from './AdminInvitePage';

const h = vi.hoisted(() => ({ create: null, setActive: vi.fn() }));
vi.mock('@clerk/clerk-react', () => ({
  useSignUp: () => ({ isLoaded: true, signUp: { create: (a) => h.create(a) }, setActive: (a) => h.setActive(a) }),
}));

function Harness({ url }) {
  const identity = useMemo(() => ({ mode: IDENTITY_MODE.CLERK, isLoaded: true, isSignedIn: false, signOut: async () => {} }), []);
  return (
    <IdentityContext.Provider value={identity}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path={ROUTES.adminAcceptInvite} element={<AdminInvitePage />} />
          <Route path={ROUTES.adminLogin} element={<p>admin sign in page</p>} />
        </Routes>
      </MemoryRouter>
    </IdentityContext.Provider>
  );
}

beforeEach(() => {
  h.create = vi.fn(async () => ({ status: 'complete', createdSessionId: 'sess_1' }));
  h.setActive = vi.fn(async () => {});
});

describe('AdminInvitePage', () => {
  it('asks for names and a password only, never a student ID', () => {
    render(<Harness url={`${ROUTES.adminAcceptInvite}?__clerk_ticket=tkt_1`} />);
    expect(screen.getByLabelText(/first name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
    expect(screen.queryByText(/student id/i)).toBeNull();
  });

  it('creates the account from the invitation ticket without a username, then opens the admin check', async () => {
    const user = userEvent.setup();
    render(<Harness url={`${ROUTES.adminAcceptInvite}?__clerk_ticket=tkt_1`} />);
    await user.type(screen.getByLabelText(/first name/i), 'Sam');
    await user.type(screen.getByLabelText(/last name/i), 'Successor');
    await user.type(screen.getByLabelText(/^password$/i), 'correct horse battery');
    await user.type(screen.getByLabelText(/confirm password/i), 'correct horse battery');
    await user.click(screen.getByRole('button', { name: /create account/i }));
    await waitFor(() => expect(h.setActive).toHaveBeenCalledWith({ session: 'sess_1' }));
    expect(h.create).toHaveBeenCalledWith({ strategy: 'ticket', ticket: 'tkt_1', firstName: 'Sam', lastName: 'Successor', password: 'correct horse battery' });
    expect(h.create.mock.calls[0][0]).not.toHaveProperty('username');
    expect(await screen.findByText('admin sign in page')).toBeInTheDocument();
  });

  it('shows the 15-character rule and blocks a shorter password', async () => {
    const user = userEvent.setup();
    render(<Harness url={`${ROUTES.adminAcceptInvite}?__clerk_ticket=tkt_1`} />);
    expect(screen.getByText(/at least 15 characters/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/first name/i), 'Sam');
    await user.type(screen.getByLabelText(/last name/i), 'S');
    await user.type(screen.getByLabelText(/^password$/i), 'only-14-chars!');
    await user.type(screen.getByLabelText(/confirm password/i), 'only-14-chars!');
    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(screen.getByText(/use at least 15 characters/i)).toBeInTheDocument();
    expect(h.create).not.toHaveBeenCalled();
  });

  it('explains a link that has no ticket', () => {
    render(<Harness url={ROUTES.adminAcceptInvite} />);
    expect(screen.getByText(/invitation link incomplete/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/first name/i)).toBeNull();
  });

  it('reports what Clerk still needs instead of failing silently', async () => {
    h.create = vi.fn(async () => ({ status: 'missing_requirements', missingFields: ['username'] }));
    const user = userEvent.setup();
    render(<Harness url={`${ROUTES.adminAcceptInvite}?__clerk_ticket=tkt_1`} />);
    await user.type(screen.getByLabelText(/first name/i), 'Sam');
    await user.type(screen.getByLabelText(/last name/i), 'S');
    await user.type(screen.getByLabelText(/^password$/i), 'a-long-passphrase-123');
    await user.type(screen.getByLabelText(/confirm password/i), 'a-long-passphrase-123');
    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/still needs: username/i);
    expect(h.setActive).not.toHaveBeenCalled();
  });
});
