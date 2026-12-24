import React, { useEffect, useMemo, useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CurrentUserProvider } from '../../auth/CurrentUserProvider';
import { IDENTITY_MODE, IdentityContext } from '../../auth/identityContext';
import { ROUTES } from '../../routes/paths';
import AdminLoginPage, { NO_ADMIN_ACCESS } from './AdminLoginPage';

const h = vi.hoisted(() => ({ me: null, meError: null, signInCreate: null, signOutCalls: [], setSignedIn: null }));

vi.mock('../../api/services/authService', () => ({
  getCurrentUser: () => (h.meError ? Promise.reject(h.meError) : Promise.resolve(h.me)),
}));
// The package exposes only the type guard here, not the error class, so a marker property stands in for it.
vi.mock('@clerk/clerk-react/errors', () => ({ isClerkAPIResponseError: (e) => Boolean(e?.clerkError) }));
vi.mock('@clerk/clerk-react', () => ({
  useSignIn: () => ({
    isLoaded: true,
    signIn: {
      create: (args) => h.signInCreate(args),
      attemptFirstFactor: async () => ({ status: 'needs_new_password' }),
      resetPassword: async () => ({ status: 'complete', createdSessionId: 'sess_reset' }),
    },
    setActive: async () => h.setSignedIn(true),
  }),
}));

function Harness({ signedInAtStart = false }) {
  const [signedIn, setSignedIn] = useState(signedInAtStart);
  useEffect(() => {
    h.setSignedIn = setSignedIn;
  }, []);
  const identity = useMemo(
    () => ({
      mode: IDENTITY_MODE.CLERK,
      isLoaded: true,
      isSignedIn: signedIn,
      signOut: async (options) => {
        h.signOutCalls.push(options);
        setSignedIn(false);
      },
    }),
    [signedIn],
  );
  const client = useMemo(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }), []);
  return (
    <QueryClientProvider client={client}>
      <IdentityContext.Provider value={identity}>
        <MemoryRouter initialEntries={[ROUTES.adminLogin]}>
          <CurrentUserProvider>
            <Routes>
              <Route path={ROUTES.adminLogin} element={<AdminLoginPage />} />
              <Route path={ROUTES.adminHome} element={<p>admin home</p>} />
              <Route path={ROUTES.studentHome} element={<p>student home</p>} />
              <Route path={ROUTES.home} element={<p>landing</p>} />
            </Routes>
          </CurrentUserProvider>
        </MemoryRouter>
      </IdentityContext.Provider>
    </QueryClientProvider>
  );
}

async function signIn(email = 'person@campus.edu') {
  await userEvent.type(screen.getByLabelText(/email address/i), email);
  await userEvent.type(screen.getByLabelText(/^password$/i), 'correct horse');
  await userEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
}

describe('AdminLoginPage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    h.me = null;
    h.meError = null;
    h.signOutCalls = [];
    h.signInCreate = vi.fn(async () => ({ status: 'complete', createdSessionId: 'sess_1' }));
  });

  it('has email and password only: no register tab, student ID field or create-account link', () => {
    render(<Harness />);
    expect(screen.getByRole('heading', { name: /administrator sign in/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
    expect(screen.queryByText(/student id/i)).toBeNull();
    expect(screen.queryByText(/register|create (an )?account/i)).toBeNull();
    expect(screen.getByRole('link', { name: /back to landing page/i })).toBeInTheDocument();
  });

  it('sends an administrator to the admin home', async () => {
    h.me = { id: '1', role: 'administrator', is_active: true };
    render(<Harness />);
    await signIn('desk@campus.edu');
    expect(await screen.findByText('admin home')).toBeInTheDocument();
    expect(h.signInCreate).toHaveBeenCalledWith({ identifier: 'desk@campus.edu', password: 'correct horse' });
    expect(h.signOutCalls).toHaveLength(0);
  });

  it('signs a student out at once, stays on the page and shows a generic error', async () => {
    h.me = { id: '2', role: 'student', is_active: true };
    render(<Harness />);
    await signIn('student@campus.edu');
    expect(await screen.findByText(NO_ADMIN_ACCESS)).toBeInTheDocument();
    await waitFor(() => expect(h.signOutCalls).toEqual([{ redirectUrl: ROUTES.adminLogin }]));
    expect(screen.queryByText('student home')).toBeNull();
    expect(screen.queryByText('admin home')).toBeNull();
    expect(screen.getByRole('heading', { name: /administrator sign in/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument(); // the form is back for another try
  });

  it('treats a deactivated account (403 from the backend) like any non-administrator', async () => {
    h.meError = Object.assign(new Error('deactivated'), { status: 403 });
    render(<Harness />);
    await signIn();
    expect(await screen.findByText(NO_ADMIN_ACCESS)).toBeInTheDocument();
    await waitFor(() => expect(h.signOutCalls).toHaveLength(1));
  });

  it('says the check failed, not that access is denied, when the backend cannot be reached after sign-in', async () => {
    h.meError = Object.assign(new Error('Could not reach the server.'), { status: 0 }); // e.g. blocked by CORS
    render(<Harness />);
    await signIn();
    expect(await screen.findByText(/could not verify your account/i)).toBeInTheDocument();
    expect(screen.queryByText(NO_ADMIN_ACCESS)).toBeNull();
    await waitFor(() => expect(h.signOutCalls).toEqual([{ redirectUrl: ROUTES.adminLogin }]));
    expect(await screen.findByLabelText(/^password$/i)).toBeEnabled();
  });

  it.each([
    ['administrator', 'admin home'],
    ['student', NO_ADMIN_ACCESS],
  ])('checks the backend role after a password reset too (%s)', async (role, expected) => {
    h.me = { id: '1', role, is_active: true };
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: /forgot password/i }));
    await userEvent.type(screen.getByLabelText(/email address/i), 'person@campus.edu');
    await userEvent.click(screen.getByRole('button', { name: /send code/i }));
    await userEvent.type(await screen.findByLabelText(/verification code/i), '123456');
    await userEvent.click(screen.getByRole('button', { name: /^continue$/i }));
    await userEvent.type(await screen.findByLabelText(/^new password$/i), 'correct horse battery staple');
    await userEvent.type(screen.getByLabelText(/confirm new password/i), 'correct horse battery staple');
    await userEvent.click(screen.getByRole('button', { name: /change password and sign in/i }));
    expect(await screen.findByText(expected)).toBeInTheDocument();
    expect(h.signOutCalls).toHaveLength(role === 'student' ? 1 : 0);
  });

  it('gives the same message for any Clerk rejection, so it cannot reveal which emails exist', async () => {
    h.signInCreate = vi.fn(async () => {
      throw Object.assign(new Error('x'), {
        clerkError: true,
        errors: [{ code: 'form_identifier_not_found', message: "Couldn't find your account.", longMessage: "Couldn't find your account.", meta: { paramName: 'identifier' } }],
      });
    });
    render(<Harness />);
    await signIn('nobody@campus.edu');
    expect(await screen.findByText('The email or password is incorrect.')).toBeInTheDocument();
    expect(screen.queryByText(/couldn't find/i)).toBeNull();
  });

  it('shows the extra-step notice instead of a role check when Clerk needs a second factor', async () => {
    h.signInCreate = vi.fn(async () => ({ status: 'needs_second_factor' }));
    render(<Harness />);
    await signIn();
    expect(await screen.findByText(/two-step verification/i)).toBeInTheDocument();
    expect(h.signOutCalls).toHaveLength(0);
  });

  it('redirects an already signed-in administrator straight to the admin home', async () => {
    h.me = { id: '1', role: 'administrator', is_active: true };
    render(<Harness signedInAtStart />);
    expect(await screen.findByText('admin home')).toBeInTheDocument();
  });

  it('tells an already signed-in student they have no administrator access, without signing them out', async () => {
    h.me = { id: '2', role: 'student', is_active: true };
    render(<Harness signedInAtStart />);
    expect(await screen.findByText(NO_ADMIN_ACCESS)).toBeInTheDocument();
    expect(screen.queryByLabelText(/email address/i)).toBeNull();
    expect(screen.getByRole('link', { name: /go to your dashboard/i })).toHaveAttribute('href', ROUTES.studentHome);
    expect(h.signOutCalls).toHaveLength(0);
  });

  it('shows the real problem, not "no administrator access", when the backend fails for another reason', async () => {
    h.meError = Object.assign(new Error('This email or student ID is already linked to another account.'), { status: 409 });
    render(<Harness signedInAtStart />);
    expect(await screen.findByText(/already linked to another account/)).toBeInTheDocument();
    expect(screen.queryByText(NO_ADMIN_ACCESS)).toBeNull();
    expect(screen.getByRole('button', { name: /sign out/i })).toBeInTheDocument();
  });

  it('keeps the no-access message for a signed-in account the backend rejects with 403', async () => {
    h.meError = Object.assign(new Error('A valid student ID is required.'), { status: 403 });
    render(<Harness signedInAtStart />);
    expect(await screen.findByText(NO_ADMIN_ACCESS)).toBeInTheDocument();
  });
});

describe('AdminLoginPage lock after repeated failures', () => {
  const reject = (code = 'form_password_incorrect') =>
    vi.fn(async () => {
      throw Object.assign(new Error('x'), { clerkError: true, errors: [{ code, message: 'x' }] });
    });
  const email = () => screen.getByLabelText(/email address/i);
  const password = () => screen.getByLabelText(/^password$/i);
  const button = () => screen.getByRole('button', { name: /^sign in$/i });
  const attempt = async () => {
    fireEvent.change(email(), { target: { value: 'desk@campus.edu' } });
    fireEvent.change(password(), { target: { value: 'wrong horse' } });
    await act(async () => fireEvent.click(button()));
  };

  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
    h.me = null;
    h.meError = null;
    h.signInCreate = reject();
  });
  afterEach(() => vi.useRealTimers());

  it('disables the inputs and button for 5 minutes after 5 failures, also after a reload', async () => {
    const { unmount } = render(<Harness />);
    for (let i = 0; i < 4; i += 1) await attempt();
    expect(button()).toBeEnabled();
    await attempt();
    for (const el of [email(), password(), button()]) expect(el).toBeDisabled();
    expect(screen.getByText('Try again in 5:00')).toBeInTheDocument();
    fireEvent.submit(button().closest('form'));
    expect(h.signInCreate).toHaveBeenCalledTimes(5);

    unmount();
    render(<Harness />);
    expect(button()).toBeDisabled();
    await act(async () => vi.advanceTimersByTime(299_000));
    expect(button()).toBeDisabled();
    expect(screen.getByText('Try again in 0:01')).toBeInTheDocument();
    await act(async () => vi.advanceTimersByTime(1_000));
    for (const el of [email(), password(), button()]) expect(el).toBeEnabled();
    await attempt(); // starts a fresh count
    expect(button()).toBeEnabled();
  });

  it('locks at once when Clerk says the account is locked', async () => {
    h.signInCreate = reject('user_locked');
    render(<Harness />);
    await attempt();
    expect(button()).toBeDisabled();
  });

  it('does not count connection problems', async () => {
    h.signInCreate = vi.fn(async () => {
      throw new Error('network');
    });
    render(<Harness />);
    for (let i = 0; i < 6; i += 1) await attempt();
    expect(button()).toBeEnabled();
  });

  it.each([
    ['a rate limit', { status: 429, errors: [{ code: 'too_many_requests', message: 'x' }] }, /too many attempts/i],
    ['an existing session', { status: 400, errors: [{ code: 'session_exists', message: 'x' }] }, /already signed in/i],
    ['a request Clerk does not accept', { status: 422, errors: [{ code: 'form_param_unknown', message: 'x' }] }, /something went wrong on our side/i],
    ['a Clerk outage', { status: 503, errors: [] }, /not available right now/i],
  ])('does not call %s a wrong password or count it', async (_name, details, expected) => {
    h.signInCreate = vi.fn(async () => {
      throw Object.assign(new Error('x'), { clerkError: true, ...details });
    });
    render(<Harness />);
    for (let i = 0; i < 6; i += 1) await attempt();
    expect(screen.getByText(expected)).toBeInTheDocument();
    expect(screen.queryByText('The email or password is incorrect.')).toBeNull();
    expect(button()).toBeEnabled();
  });

  it('is reset by an administrator sign-in, but not by a student one', async () => {
    const stored = () => window.localStorage.getItem('admin-sign-in-lock');
    render(<Harness />);
    await attempt();
    h.signInCreate = vi.fn(async () => ({ status: 'complete', createdSessionId: 's' }));
    h.me = { id: '2', role: 'student', is_active: true };
    await attempt();
    await act(async () => vi.advanceTimersByTimeAsync(100));
    expect(screen.getByText(NO_ADMIN_ACCESS)).toBeInTheDocument();
    expect(stored()).not.toBeNull();
    h.me = { id: '1', role: 'administrator', is_active: true };
    await attempt();
    await act(async () => vi.advanceTimersByTimeAsync(100));
    expect(screen.getByText('admin home')).toBeInTheDocument();
    expect(stored()).toBeNull();
  });
});
