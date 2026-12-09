import React from 'react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const h = vi.hoisted(() => ({ create: null, prepare: null }));
vi.mock('@clerk/clerk-react/errors', () => ({ isClerkAPIResponseError: (e) => Boolean(e?.clerkError) }));
vi.mock('@clerk/clerk-react', () => ({
  useSignUp: () => ({ isLoaded: true, signUp: { create: (a) => h.create(a), prepareEmailAddressVerification: (a) => h.prepare(a) }, setActive: vi.fn() }),
}));

const { default: ClerkSignUpForm } = await import('./ClerkSignUpForm.jsx');

const clerkError = (...errors) => Object.assign(new Error('clerk'), { clerkError: true, errors });

beforeEach(() => {
  h.create = vi.fn().mockResolvedValue({});
  h.prepare = vi.fn().mockResolvedValue({});
});

async function fill(user, password) {
  await user.type(screen.getByLabelText(/first name/i), 'Jane');
  await user.type(screen.getByLabelText(/last name/i), 'Doe');
  await user.type(screen.getByLabelText(/student id number/i), '20240123');
  await user.type(screen.getByLabelText(/email address/i), 'jane@campus.edu');
  await user.type(screen.getByLabelText(/^password$/i), password);
  await user.type(screen.getByLabelText(/confirm password/i), password);
  await user.click(screen.getByRole('button', { name: /create account/i }));
}

describe('register form password rule', () => {
  it('shows the 15-character rule next to the password field', () => {
    renderWithProviders(<ClerkSignUpForm />);
    expect(screen.getByText(/at least 15 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/data breach/i)).toBeInTheDocument();
  });

  it('blocks a 14-character password before calling Clerk', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ClerkSignUpForm />);
    await fill(user, 'abcdefghijklmn');
    expect(screen.getByText(/use at least 15 characters \(you have 14\)/i)).toBeInTheDocument();
    expect(h.create).not.toHaveBeenCalled();
  });

  it('accepts exactly 15 characters and still sends the student ID as the username', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ClerkSignUpForm />);
    await fill(user, 'abcdefghijklmno');
    await vi.waitFor(() => expect(h.create).toHaveBeenCalled());
    expect(h.create.mock.calls[0][0]).toMatchObject({ username: 's20240123', password: 'abcdefghijklmno', emailAddress: 'jane@campus.edu' });
  });

  it('shows a friendly message when Clerk reports the password was found in a data breach', async () => {
    h.create.mockRejectedValue(clerkError({ code: 'form_password_pwned', message: 'Password has been found in an online data breach.', meta: { paramName: 'password' } }));
    const user = userEvent.setup();
    renderWithProviders(<ClerkSignUpForm />);
    await fill(user, 'password1234567890');
    expect(await screen.findByText(/this password has appeared in a data breach/i)).toBeInTheDocument();
    expect(screen.queryByText(/found in an online data breach/i)).toBeNull();
  });

  it('still requires a valid student ID for students', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ClerkSignUpForm />);
    await user.type(screen.getByLabelText(/first name/i), 'Jane');
    await user.type(screen.getByLabelText(/last name/i), 'Doe');
    await user.type(screen.getByLabelText(/student id number/i), '123');
    await user.type(screen.getByLabelText(/email address/i), 'jane@campus.edu');
    await user.type(screen.getByLabelText(/^password$/i), 'abcdefghijklmno');
    await user.type(screen.getByLabelText(/confirm password/i), 'abcdefghijklmno');
    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(screen.getByText(/student id must be 6–10 digits/i)).toBeInTheDocument();
    expect(h.create).not.toHaveBeenCalled();
  });
});
