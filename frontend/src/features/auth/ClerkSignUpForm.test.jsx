import React from 'react';
import { screen } from '@testing-library/react';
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
});
