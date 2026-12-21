import React from 'react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const h = vi.hoisted(() => ({
  signIn: { create: null, prepareFirstFactor: null, attemptFirstFactor: null, prepareSecondFactor: null, attemptSecondFactor: null, supportedFirstFactors: [], resetPassword: null },
  setActive: null,
}));
vi.mock('@clerk/clerk-react/errors', () => ({ isClerkAPIResponseError: (e) => Boolean(e?.clerkError) }));
vi.mock('@clerk/clerk-react', () => ({ useSignIn: () => ({ isLoaded: true, signIn: h.signIn, setActive: (a) => h.setActive(a) }) }));

const { default: ClerkSignInForm } = await import('./ClerkSignInForm.jsx');
const { default: AdminSignInForm } = await import('./AdminSignInForm.jsx');

const clerkError = (...errors) => Object.assign(new Error('clerk'), { clerkError: true, errors });
const clientTrust = (factors = [{ strategy: 'email_code', emailAddressId: 'idn_1' }]) => ({ status: 'needs_client_trust', supportedSecondFactors: factors });

beforeEach(() => {
  h.setActive = vi.fn(async () => {});
  for (const name of ['create', 'prepareFirstFactor', 'attemptFirstFactor', 'prepareSecondFactor', 'attemptSecondFactor', 'resetPassword']) h.signIn[name] = vi.fn();
  h.signIn.create.mockResolvedValue({ status: 'complete', createdSessionId: 'sess_1' });
});

async function fillStudent(user) {
  await user.type(screen.getByLabelText(/student id or email/i), 'student@campus.edu');
  await user.type(screen.getByLabelText(/^password$/i), 'any old password');
  await user.click(screen.getByRole('button', { name: /^sign in$/i }));
}

describe.each([
  ['student form (/login)', () => <ClerkSignInForm />, async (user) => fillStudent(user)],
  [
    'administrator form (/admin/login)',
    () => <AdminSignInForm onSubmitted={() => {}} />,
    async (user) => {
      await user.type(screen.getByLabelText(/email address/i), 'admin@campus.edu');
      await user.type(screen.getByLabelText(/^password$/i), 'any old password');
      await user.click(screen.getByRole('button', { name: /^sign in$/i }));
    },
  ],
])('%s: extra sign-in steps', (_name, form, fill) => {
  it('asks for the e-mailed code on a new device (needs_client_trust) and finishes sign-in with it', async () => {
    h.signIn.create.mockResolvedValue(clientTrust());
    h.signIn.prepareSecondFactor.mockResolvedValue({});
    h.signIn.attemptSecondFactor.mockResolvedValue({ status: 'complete', createdSessionId: 'sess_2' });
    const user = userEvent.setup();
    renderWithProviders(form());
    await fill(user);
    expect(await screen.findByRole('heading', { name: /check your email/i })).toBeInTheDocument();
    expect(h.signIn.prepareSecondFactor).toHaveBeenCalledWith({ strategy: 'email_code' });
    await user.type(screen.getByLabelText(/verification code/i), '123456');
    await user.click(screen.getByRole('button', { name: /verify and sign in/i }));
    await vi.waitFor(() => expect(h.setActive).toHaveBeenCalledWith({ session: 'sess_2' }));
    expect(h.signIn.attemptSecondFactor).toHaveBeenCalledWith({ strategy: 'email_code', code: '123456' });
  });

  it('handles needs_second_factor the same way, preferring the e-mailed code over other methods', async () => {
    h.signIn.create.mockResolvedValue({ status: 'needs_second_factor', supportedSecondFactors: [{ strategy: 'totp' }, { strategy: 'email_code' }] });
    const user = userEvent.setup();
    renderWithProviders(form());
    await fill(user);
    expect(await screen.findByRole('heading', { name: /check your email/i })).toBeInTheDocument();
    expect(h.signIn.prepareSecondFactor).toHaveBeenCalledWith({ strategy: 'email_code' });
  });

  it('asks for an authenticator code without sending anything when only totp is available', async () => {
    h.signIn.create.mockResolvedValue({ status: 'needs_second_factor', supportedSecondFactors: [{ strategy: 'totp' }] });
    const user = userEvent.setup();
    renderWithProviders(form());
    await fill(user);
    expect(await screen.findByRole('heading', { name: /authenticator code/i })).toBeInTheDocument();
    expect(h.signIn.prepareSecondFactor).not.toHaveBeenCalled();
  });

  it('shows a friendly message for a wrong code and keeps the step open', async () => {
    h.signIn.create.mockResolvedValue(clientTrust());
    h.signIn.attemptSecondFactor.mockRejectedValue(clerkError({ code: 'form_code_incorrect', message: 'Incorrect code', meta: { paramName: 'code' } }));
    const user = userEvent.setup();
    renderWithProviders(form());
    await fill(user);
    await user.type(await screen.findByLabelText(/verification code/i), '000000');
    await user.click(screen.getByRole('button', { name: /verify and sign in/i }));
    expect(await screen.findByText(/that code is not correct/i)).toBeInTheDocument();
    expect(h.setActive).not.toHaveBeenCalled();
  });

  it('checks the code format before calling Clerk', async () => {
    h.signIn.create.mockResolvedValue(clientTrust());
    const user = userEvent.setup();
    renderWithProviders(form());
    await fill(user);
    await user.type(await screen.findByLabelText(/verification code/i), '123');
    await user.click(screen.getByRole('button', { name: /verify and sign in/i }));
    expect(screen.getByText('The code is 6 digits.')).toBeInTheDocument();
    expect(h.signIn.attemptSecondFactor).not.toHaveBeenCalled();
  });

  it('goes back to the sign-in form from the code step', async () => {
    h.signIn.create.mockResolvedValue(clientTrust());
    const user = userEvent.setup();
    renderWithProviders(form());
    await fill(user);
    await user.click(await screen.findByRole('button', { name: /back to sign in/i }));
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
  });

  it('keeps the old explicit message when Clerk asks for a second factor we cannot collect', async () => {
    h.signIn.create.mockResolvedValue({ status: 'needs_second_factor', supportedSecondFactors: [{ strategy: 'passkey' }] });
    const user = userEvent.setup();
    renderWithProviders(form());
    await fill(user);
    expect(await screen.findByText(/two-step verification/i)).toBeInTheDocument();
  });

  it('handles needs_first_factor explicitly: signs in with an e-mailed code when Clerk offers one', async () => {
    h.signIn.create.mockResolvedValue({ status: 'needs_first_factor', supportedFirstFactors: [{ strategy: 'email_code', emailAddressId: 'idn_9' }] });
    h.signIn.attemptFirstFactor.mockResolvedValue({ status: 'complete', createdSessionId: 'sess_3' });
    const user = userEvent.setup();
    renderWithProviders(form());
    await fill(user);
    expect(await screen.findByLabelText(/verification code/i)).toBeInTheDocument();
    expect(h.signIn.prepareFirstFactor).toHaveBeenCalledWith({ strategy: 'email_code', emailAddressId: 'idn_9' });
    await user.type(screen.getByLabelText(/verification code/i), '654321');
    await user.click(screen.getByRole('button', { name: /verify and sign in/i }));
    await vi.waitFor(() => expect(h.setActive).toHaveBeenCalledWith({ session: 'sess_3' }));
    expect(h.signIn.attemptFirstFactor).toHaveBeenCalledWith({ strategy: 'email_code', code: '654321' });
  });

  it('handles needs_first_factor without any usable method with a message that points to "Forgot password?"', async () => {
    h.signIn.create.mockResolvedValue({ status: 'needs_first_factor', supportedFirstFactors: [{ strategy: 'password' }] });
    const user = userEvent.setup();
    renderWithProviders(form());
    await fill(user);
    const notice = await screen.findByText(/cannot sign in with a password right now/i);
    expect(notice).toHaveTextContent(/forgot password/i);
  });

  it('shows a "Forgot password?" link that opens the reset flow, and can come back', async () => {
    const user = userEvent.setup();
    renderWithProviders(form());
    await user.click(screen.getByRole('button', { name: /forgot password/i }));
    expect(screen.getByRole('heading', { name: /reset your password/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /back to sign in/i }));
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
  });
});
