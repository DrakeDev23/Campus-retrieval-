import React from 'react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';
import { ROUTES } from '../../routes/paths';
import appSource from '../../App.jsx?raw';

const session = vi.hoisted(() => ({ role: 'student' }));
vi.mock('../../auth/CurrentUserProvider', () => ({
  useCurrentUser: () => ({
    user: { id: 'me', email: 'me@campus.edu', first_name: 'Me', role: session.role },
    role: session.role,
    isAdmin: session.role === 'administrator',
    signOut: vi.fn(),
  }),
}));
const conversations = vi.fn();
const claimEndpoints = vi.fn();
vi.mock('../../api/services/conversationsService', () => ({ listConversations: (...a) => conversations(...a) }));
vi.mock('../../api/services/notificationsService', () => ({ listNotifications: () => Promise.resolve({ unread_count: 1, items: [] }) }));
vi.mock('../../api/services/claimsService', () => ({ getClaim: (...a) => claimEndpoints(...a) }));

const { default: NotificationBell } = await import('../../components/app/NotificationBell.jsx');
const { default: MessagesPage } = await import('./MessagesPage.jsx');

const conversation = {
  claim_id: 'claim-42',
  item_id: 'item-1',
  item_title: 'Blue umbrella',
  claim_status: 'pending_review',
  unread_count: 1,
  last_message_at: '2026-01-02T10:00:00Z',
  last_message_preview: 'Which brand?',
  last_message_from_me: false,
  claimant: null,
};

function renderApp(route = '/dashboard') {
  return renderWithProviders(
    <>
      <NotificationBell />
      <Routes>
        <Route path="*" element={<p>other page</p>} />
        <Route path={ROUTES.messages} element={<MessagesPage />} />
        <Route path={ROUTES.messageThread} element={<p>chat page</p>} />
      </Routes>
    </>,
    { route },
  );
}

beforeEach(() => {
  conversations.mockReset().mockResolvedValue({ items: [conversation], page: 1, page_size: 20, total: 1 });
  claimEndpoints.mockReset();
});

describe.each([['student'], ['administrator']])('Messages from the notification bell (%s)', (role) => {
  beforeEach(() => {
    session.role = role;
  });

  it('opens the central inbox, not a single claim, and loads it without a 404', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(await screen.findByRole('button', { name: /^Notifications/ }));
    await user.click(screen.getByRole('link', { name: 'View all messages' }));

    expect(await screen.findByRole('heading', { name: 'Messages' })).toBeInTheDocument();
    expect(await screen.findByText('Blue umbrella')).toBeInTheDocument();
    expect(screen.queryByText('Not found')).toBeNull();
    expect(conversations).toHaveBeenCalledWith({ page: 1, pageSize: 20 }, expect.anything());
    expect(claimEndpoints).not.toHaveBeenCalled(); // the inbox never asks for one claim by id
  });

  it('opens the matching claim chat from an inbox entry', async () => {
    const user = userEvent.setup();
    renderApp(ROUTES.messages);
    const entry = await screen.findByRole('link', { name: /Blue umbrella/ });
    expect(entry).toHaveAttribute('href', '/messages/claim-42');
    await user.click(entry);
    expect(await screen.findByText('chat page')).toBeInTheDocument();
  });
});

describe('Messages navigation targets', () => {
  it('registers the inbox route inside the signed-in layout, outside the role-only groups', () => {
    const messagesRoute = appSource.indexOf('path={ROUTES.messages}');
    expect(messagesRoute).toBeGreaterThan(appSource.indexOf('<AppLayout />'));
    expect(messagesRoute).toBeLessThan(appSource.indexOf('<RequireRole roles={[ROLE.STUDENT]}')); // open to students and administrators
    expect(appSource).toContain('path={ROUTES.messageThread}');
  });
});
