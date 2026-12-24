import React from 'react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const h = vi.hoisted(() => ({ signIn: {}, setActive: null }));
vi.mock('@clerk/clerk-react/errors', () => ({ isClerkAPIResponseError: (e) => Boolean(e?.clerkError) }));
vi.mock('@clerk/clerk-react', () => ({ useSignIn: () => ({ isLoaded: true, signIn: h.signIn, setActive: (a) => h.setActive(a) }) }));

const { default: ForgotPasswordFlow } = await import('./ForgotPasswordFlow.jsx');

const clerkError = (...errors) => Object.assign(new Error('clerk'), { clerkError: true, errors });
const LONG = 'correct horse battery staple';

beforeEach(() => {
  h.setActive = vi.fn(async () => {});
  h.signIn.create = vi.fn().mockResolvedValue({});
  h.signIn.attemptFirstFactor = vi.fn().mockResolvedValue({ status: 'needs_new_password' });
  h.signIn.resetPassword = vi.fn().mockResolvedValue({ status: 'complete', createdSessionId: 'sess_reset' });
});

async function toCodeStep(user, email = 'person@campus.edu') {
  await user.type(screen.getByLabelText(/email address/i), email);
  await user.click(screen.getByRole('button', { name: /send code/i }));
  return screen.findByRole('heading', { name: /check your email/i });
}

async function toPasswordStep(user) {
  await toCodeStep(user);
  await user.type(screen.getByLabelText(/verification code/i), '123456');
  await user.click(screen.getByRole('button', { name: /^continue$/i }));
  return screen.findByRole('heading', { name: /choose a new password/i });
}

describe('ForgotPasswordFlow', () => {
  it('resets the password: email, code, new password, then signs in', async () => {
    const onDone = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<ForgotPasswordFlow onBack={() => {}} onDone={onDone} />);
    await toPasswordStep(user);
    expect(h.signIn.create).toHaveBeenCalledWith({ strategy: 'reset_password_email_code', identifier: 'person@campus.edu' });
    expect(h.signIn.attemptFirstFactor).toHaveBeenCalledWith({ strategy: 'reset_password_email_code', code: '123456' });
    await user.type(screen.getByLabelText(/^new password$/i), LONG);
    await user.type(screen.getByLabelText(/confirm new password/i), LONG);
    await user.click(screen.getByRole('button', { name: /change password and sign in/i }));
    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(h.signIn.resetPassword).toHaveBeenCalledWith({ password: LONG });
    expect(h.setActive).toHaveBeenCalledWith({ session: 'sess_reset' });
  });

  it('shows the 15-character minimum and blocks a shorter password without calling Clerk', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ForgotPasswordFlow onBack={() => {}} />);
    await toPasswordStep(user);
    expect(screen.getAllByText(/at least 15 characters/i).length).toBeGreaterThan(0);
    await user.type(screen.getByLabelText(/^new password$/i), 'only14chars!!!');
    await user.type(screen.getByLabelText(/confirm new password/i), 'only14chars!!!');
    await user.click(screen.getByRole('button', { name: /change password and sign in/i }));
    expect(screen.getByText(/use at least 15 characters \(you have 14\)/i)).toBeInTheDocument();
    expect(h.signIn.resetPassword).not.toHaveBeenCalled();
  });

  it('requires the confirmation to match', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ForgotPasswordFlow onBack={() => {}} />);
    await toPasswordStep(user);
    await user.type(screen.getByLabelText(/^new password$/i), LONG);
    await user.type(screen.getByLabelText(/confirm new password/i), `${LONG}!`);
    await user.click(screen.getByRole('button', { name: /change password and sign in/i }));
    expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument();
    expect(h.signIn.resetPassword).not.toHaveBeenCalled();
  });

  it('explains a password found in a data breach', async () => {
    h.signIn.resetPassword.mockRejectedValue(clerkError({ code: 'form_password_pwned', message: 'breach', meta: { paramName: 'password' } }));
    const user = userEvent.setup();
    renderWithProviders(<ForgotPasswordFlow onBack={() => {}} />);
    await toPasswordStep(user);
    await user.type(screen.getByLabelText(/^new password$/i), 'password1234567890');
    await user.type(screen.getByLabelText(/confirm new password/i), 'password1234567890');
    await user.click(screen.getByRole('button', { name: /change password and sign in/i }));
    expect(await screen.findByText(/appeared in a data breach/i)).toBeInTheDocument();
    expect(h.setActive).not.toHaveBeenCalled();
  });

  it.each([
    ['a request error', clerkError({ code: 'form_param_unknown', message: 'x is not a valid parameter', meta: { paramName: 'x' } }), /something went wrong on our side/i],
    ['an error on a field this step does not show', clerkError({ code: 'odd', message: 'raw detail', meta: { paramName: 'code' } }), /something went wrong/i],
    ['a lost connection', new Error('network'), /check your connection/i],
  ])('shows a safe message and allows another try after %s', async (_name, error, expected) => {
    h.signIn.resetPassword.mockRejectedValueOnce(error);
    const onDone = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<ForgotPasswordFlow onBack={() => {}} onDone={onDone} />);
    await toPasswordStep(user);
    await user.type(screen.getByLabelText(/^new password$/i), LONG);
    await user.type(screen.getByLabelText(/confirm new password/i), LONG);
    await user.click(screen.getByRole('button', { name: /change password and sign in/i }));
    expect(await screen.findByText(expected)).toBeInTheDocument();
    expect(screen.queryByText(/not a valid parameter|raw detail/i)).toBeNull();
    expect(onDone).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /change password and sign in/i })); // not stuck loading
    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it('shows a Clerk problem with the address on the email field', async () => {
    h.signIn.create.mockRejectedValue(clerkError({ code: 'form_param_format_invalid', message: 'Enter a valid address.', meta: { paramName: 'identifier' } }));
    const user = userEvent.setup();
    renderWithProviders(<ForgotPasswordFlow onBack={() => {}} />);
    await user.type(screen.getByLabelText(/email address/i), 'person@campus.edu');
    await user.click(screen.getByRole('button', { name: /send code/i }));
    expect(await screen.findByText('Enter a valid address.')).toBeInTheDocument();
  });

  it('continues to the code step even when no account has that address (no way to look addresses up)', async () => {
    h.signIn.create.mockRejectedValue(clerkError({ code: 'form_identifier_not_found', message: "Couldn't find your account." }));
    const user = userEvent.setup();
    renderWithProviders(<ForgotPasswordFlow onBack={() => {}} />);
    expect(await toCodeStep(user, 'nobody@campus.edu')).toBeInTheDocument();
    expect(screen.queryByText(/couldn't find/i)).toBeNull();
    expect(screen.getByText(/if an account exists/i)).toBeInTheDocument();
  });

  it.each(['form_code_incorrect', 'verification_expired'])('gives one message for a wrong or expired code (%s)', async (code) => {
    h.signIn.attemptFirstFactor.mockRejectedValue(clerkError({ code, message: 'Clerk wording' }));
    const user = userEvent.setup();
    renderWithProviders(<ForgotPasswordFlow onBack={() => {}} />);
    await toCodeStep(user);
    await user.type(screen.getByLabelText(/verification code/i), '000000');
    await user.click(screen.getByRole('button', { name: /^continue$/i }));
    expect(await screen.findByText(/not correct or has expired/i)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /choose a new password/i })).toBeNull();
  });

  it('validates the email first and can go back', async () => {
    const onBack = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<ForgotPasswordFlow onBack={onBack} />);
    await user.click(screen.getByRole('button', { name: /send code/i }));
    expect(screen.getByText(/enter your email address/i)).toBeInTheDocument();
    expect(h.signIn.create).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /back to sign in/i }));
    expect(onBack).toHaveBeenCalled();
  });

  it('starts with the address already typed on the sign-in form', () => {
    renderWithProviders(<ForgotPasswordFlow onBack={() => {}} initialEmail="typed@campus.edu" />);
    expect(screen.getByLabelText(/email address/i)).toHaveValue('typed@campus.edu');
  });
});
