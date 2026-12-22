import React from 'react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';
import ClerkSignUpForm from './ClerkSignUpForm.jsx';

vi.mock('@clerk/clerk-react', () => ({
  useSignUp: () => ({ isLoaded: true, signUp: { create: vi.fn() }, setActive: vi.fn() }),
}));

describe('ClerkSignUpForm', () => {
  it('renders the sign-up form on first paint without crashing', () => {
    renderWithProviders(<ClerkSignUpForm />);
    expect(screen.getByLabelText(/first name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/last name/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create account|sign up/i })).toBeInTheDocument();
  });

  it('the password and confirm-password eyes work separately', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ClerkSignUpForm />);
    const password = screen.getByLabelText('Password');
    const confirm = screen.getByLabelText('Confirm password');

    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password).toHaveAttribute('type', 'text');
    expect(confirm).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: 'Show password confirmation' }));
    expect(confirm).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(password).toHaveAttribute('type', 'password');
    expect(confirm).toHaveAttribute('type', 'text');
  });
});
