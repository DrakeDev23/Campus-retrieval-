import React from 'react';
import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const session = vi.hoisted(() => ({ current: null }));
vi.mock('../../auth/CurrentUserProvider', () => ({ useCurrentUser: () => session.current }));

const { default: Sidebar } = await import('./Sidebar.jsx');

const person = (role, first = 'Alex') => ({
  user: { id: 'u1', email: `${first.toLowerCase()}@campus.edu`, first_name: first, last_name: 'Tester', role, is_active: true },
  role,
  isAdmin: role === 'administrator',
  signOut: vi.fn(),
});

beforeEach(() => {
  session.current = person('student');
});

describe.each([
  ['student', 'Student', 'Student Portal'],
  ['administrator', 'Administrator', 'Admin Portal'],
])('Sidebar account card (%s)', (role, badge, portal) => {
  beforeEach(() => {
    session.current = person(role);
  });

  it('has no "Landing Page" link or text, in the sidebar or the mobile drawer layout', () => {
    for (const props of [{}, { onClose: vi.fn() }]) {
      const { unmount } = renderWithProviders(<Sidebar {...props} />);
      expect(screen.queryByRole('link', { name: /landing page/i })).toBeNull();
      expect(screen.queryByText(/landing page/i)).toBeNull();
      unmount();
    }
  });

  it('keeps the name, email, role badge and sign-out button together in the card', () => {
    renderWithProviders(<Sidebar />);
    const email = screen.getByText(`alex@campus.edu`);
    const column = email.parentElement; // name, email and badge share one column, so the badge lines up with the name
    expect(within(column).getByText('Alex')).toBeInTheDocument();
    expect(within(column).getByText(badge)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.getByText(portal)).toBeInTheDocument();
  });

  it('signs out from the card', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    renderWithProviders(<Sidebar />);
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(session.current.signOut).toHaveBeenCalled();
  });

  it('keeps the logo link to the app home', () => {
    renderWithProviders(<Sidebar />);
    expect(screen.getByRole('link', { name: /^campusretrieval/i })).toHaveAttribute('href', '/app');
  });

  it('has no landing page link in the collapsed layout either', () => {
    renderWithProviders(<Sidebar layout="collapsed" onToggleCollapse={vi.fn()} />);
    expect(screen.queryByText(/landing page/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });
});
