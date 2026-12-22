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

  it('includes a Settings link pointing to /settings', () => {
    renderWithProviders(<Sidebar />);
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
  });

  it('includes a My reports link for students only', () => {
    renderWithProviders(<Sidebar />);
    const link = screen.queryByRole('link', { name: 'My reports' });
    if (role === 'student') {
      expect(link).toHaveAttribute('href', '/my-reports');
    } else {
      expect(link).toBeNull();
    }
  });

  it('asks for confirmation before signing out from the card', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    renderWithProviders(<Sidebar />);
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(session.current.signOut).not.toHaveBeenCalled();

    const dialog = screen.getByRole('dialog', { name: 'Sign out?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Sign out?' })).toBeNull();
    expect(session.current.signOut).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Sign out?' })).getByRole('button', { name: 'Sign out' }));
    expect(session.current.signOut).toHaveBeenCalledTimes(1);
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

it.each(['student', 'administrator'])('has no Messages link (%s): the bell leads to the inbox', (role) => {
  session.current = person(role);
  renderWithProviders(<Sidebar />);
  expect(screen.queryByRole('link', { name: /messages/i })).toBeNull();
});

describe.each([['student'], ['administrator']])('Sidebar profile photo (%s)', (role) => {
  beforeEach(() => {
    session.current = person(role);
  });

  it('shows the default silhouette when there is no photo and no way to change it here', () => {
    renderWithProviders(<Sidebar />);
    expect(screen.getAllByTestId('default-avatar').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /profile photo/ })).toBeNull(); // no photo support outside Clerk
  });

  it('opens the photo dialog from the avatar when photos can be changed', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const { IDENTITY_MODE, IdentityContext } = await import('../../auth/identityContext');
    const identity = { mode: IDENTITY_MODE.CLERK, isLoaded: true, isSignedIn: true, signOut: vi.fn(), profilePhoto: { url: 'https://img.clerk.com/p', canChange: true, upload: vi.fn(), remove: vi.fn() } };
    const user = userEvent.setup();
    renderWithProviders(
      <IdentityContext.Provider value={identity}>
        <Sidebar />
      </IdentityContext.Provider>,
    );
    expect(screen.getByRole('img', { name: /Profile photo of Alex/ })).toHaveAttribute('src', 'https://img.clerk.com/p');
    await user.click(screen.getByRole('button', { name: 'Change profile photo' }));
    expect(screen.getByRole('dialog', { name: 'Profile photo' })).toBeInTheDocument();
  });
});

