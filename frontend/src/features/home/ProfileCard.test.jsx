import React from 'react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';
import ProfileCard from './ProfileCard.jsx';

const user = {
  id: 'u1',
  email: 'alice@campus.edu',
  first_name: 'Alice',
  last_name: 'Student',
  role: 'student',
  created_at: '2026-01-01T00:00:00Z',
};

vi.mock('../../auth/CurrentUserProvider', () => ({
  useCurrentUser: () => ({ user, signOut: vi.fn(), isStudent: true }),
}));

describe('ProfileCard', () => {
  it('opens the name editor without crashing', async () => {
    renderWithProviders(<ProfileCard />);
    // `errors` used to start as `useState()` (undefined); reading `errors.first_name` on the
    // first render of the name form threw and blanked the page. This exercises that render path.
    await userEvent.click(screen.getByRole('button', { name: /edit name/i }));
    expect(screen.getByLabelText(/first name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/last name/i)).toBeInTheDocument();
  });
});
