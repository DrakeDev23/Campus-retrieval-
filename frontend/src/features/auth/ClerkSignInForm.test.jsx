import React from 'react';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';
import ClerkSignInForm from './ClerkSignInForm.jsx';

// `errors` used to start as `useState()` (undefined). Reading `errors.identifier` during the
// first render threw and, with no error boundary at the time, left the whole app on a white
// screen. These tests render the real component so that regression comes back as a failing test.
vi.mock('@clerk/clerk-react', () => ({
  useSignIn: () => ({ isLoaded: true, signIn: { create: vi.fn() }, setActive: vi.fn() }),
}));

describe('ClerkSignInForm', () => {
  it('renders the sign-in form on first paint without crashing', () => {
    renderWithProviders(<ClerkSignInForm />);
    expect(screen.getByLabelText(/student id or email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
  });
});
