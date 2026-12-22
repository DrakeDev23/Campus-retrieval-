import React from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const session = vi.hoisted(() => ({ current: null }));
vi.mock('../../auth/CurrentUserProvider', () => ({ useCurrentUser: () => session.current }));
vi.mock('../../api/services/notificationsService', () => ({
  listNotifications: () => Promise.resolve({ unread_count: 0, items: [] }),
}));

const { default: AppLayout } = await import('./AppLayout.jsx');
const { NAVIGATION } = await import('../../routes/navigation');

const person = (role) => ({
  user: { id: 'u1', email: 'alex@campus.edu', first_name: 'Alex', last_name: 'Tester', role, is_active: true },
  role,
  isAdmin: role === 'administrator',
  signOut: vi.fn().mockResolvedValue(undefined),
});

function show(route) {
  renderWithProviders(
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="*" element={<h1>Page</h1>} />
      </Route>
    </Routes>,
    { route },
  );
  // jsdom applies no CSS, so the desktop sidebar is present too: the bottom navigation is the one with "More".
  return screen.getByRole('button', { name: 'More' }).closest('nav');
}

beforeEach(() => {
  session.current = person('student');
  window.matchMedia = vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});

describe.each(['student', 'administrator'])('mobile navigation (%s)', (role) => {
  beforeEach(() => {
    session.current = person(role);
  });

  it('offers every page of the sidebar: three in the bar, the rest under More', async () => {
    const nav = show('/nowhere');
    const inBar = within(nav).getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(inBar).toHaveLength(3);
    await userEvent.click(within(nav).getByRole('button', { name: 'More' }));
    const inSheet = within(screen.getByRole('dialog', { name: 'More' })).getAllByRole('link').map((a) => a.getAttribute('href'));
    expect([...inBar, ...inSheet].sort()).toEqual(NAVIGATION[role].map((l) => l.to).sort());
  });

  it('marks the current page, or More when the page is listed there', () => {
    const nav = show('/settings');
    expect(within(nav).queryByRole('link', { current: 'page' })).toBeNull();
    expect(within(nav).getByRole('button', { name: 'More' }).className).toMatch(/text-(blue-700|amber-800)/);
  });
});

describe('mobile navigation', () => {
  it('highlights the open page', () => {
    const nav = show('/browse-found-items');
    expect(within(nav).getByRole('link', { current: 'page' })).toHaveAccessibleName('Found items');
  });

  it('closes More with Escape and when a page is chosen, and returns focus to the button', async () => {
    const user = userEvent.setup();
    const nav = show('/dashboard');
    const more = within(nav).getByRole('button', { name: 'More' });
    await user.click(more);
    expect(document.body.style.overflow).toBe('hidden');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(more).toHaveFocus();
    expect(document.body.style.overflow).toBe('');

    await user.click(more);
    await user.click(within(screen.getByRole('dialog', { name: 'More' })).getByRole('link', { name: 'Settings' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks before signing out, and Escape closes only the question', async () => {
    const user = userEvent.setup();
    const nav = show('/dashboard');
    await user.click(within(nav).getByRole('button', { name: 'More' }));
    await user.click(within(screen.getByRole('dialog', { name: 'More' })).getByRole('button', { name: 'Sign out' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Sign out?' })).toBeNull();
    const sheet = screen.getByRole('dialog', { name: 'More' });
    expect(session.current.signOut).not.toHaveBeenCalled();

    await user.click(within(sheet).getByRole('button', { name: 'Sign out' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Sign out?' })).getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(session.current.signOut).toHaveBeenCalledTimes(1));
  });
});
