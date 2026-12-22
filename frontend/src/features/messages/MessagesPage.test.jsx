import React from 'react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const session = vi.hoisted(() => ({ isAdmin: false }));
vi.mock('../../auth/CurrentUserProvider', () => ({ useCurrentUser: () => ({ isAdmin: session.isAdmin, user: { id: 'me' } }) }));
const list = vi.fn();
vi.mock('../../api/services/conversationsService', () => ({ listConversations: (...a) => list(...a) }));

const { default: MessagesPage } = await import('./MessagesPage.jsx');

const row = (over) => ({
  claim_id: 'c1',
  item_id: 'i1',
  item_title: 'Blue umbrella',
  claim_status: 'pending_review',
  unread_count: 0,
  last_message_at: '2026-01-02T10:00:00Z',
  last_message_preview: 'Which brand?',
  last_message_from_me: false,
  claimant: null,
  ...over,
});
const page = (items, total = items.length) => ({ items, page: 1, page_size: 20, total });

const renderPage = () =>
  renderWithProviders(
    <Routes>
      <Route path="/messages" element={<MessagesPage />} />
      <Route path="/messages/:claimId" element={<p>chat page</p>} />
    </Routes>,
    { route: '/messages' },
  );

beforeEach(() => {
  list.mockReset();
  session.isAdmin = false;
});

describe('MessagesPage', () => {
  it('lists one conversation per claim in the order the server returns, with unread badges', async () => {
    list.mockResolvedValue(
      page([
        row({ claim_id: 'c2', item_title: 'Red scarf', unread_count: 3, last_message_preview: 'Newest reply' }),
        row({ claim_id: 'c1', item_title: 'Blue umbrella', last_message_from_me: true, last_message_preview: 'Thanks!' }),
      ]),
    );
    renderPage();
    const items = await screen.findAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText('Red scarf')).toBeInTheDocument();
    expect(within(items[0]).getByText('Newest reply')).toBeInTheDocument();
    expect(within(items[0]).getByLabelText('3 unread')).toHaveTextContent('3');
    expect(within(items[1]).getByText('Blue umbrella')).toBeInTheDocument();
    expect(within(items[1]).getByText('Thanks!')).toBeInTheDocument();
    expect(within(items[1]).getByText(/You:/)).toBeInTheDocument();
    expect(within(items[1]).queryByLabelText(/unread/)).toBeNull();
    expect(list).toHaveBeenCalledWith({ page: 1, pageSize: 20 }, expect.anything());
  });

  it('opens that claim\'s chat when a conversation is clicked', async () => {
    list.mockResolvedValue(page([row({ claim_id: 'c9' })]));
    const user = userEvent.setup();
    renderPage();
    const link = await screen.findByRole('link', { name: /Blue umbrella/ });
    expect(link).toHaveAttribute('href', '/messages/c9');
    await user.click(link);
    expect(await screen.findByText('chat page')).toBeInTheDocument();
  });

  it('shows the claimant to administrators only', async () => {
    const claimant = { id: 'u2', email: 'alice@campus.edu', first_name: 'Alice', last_name: 'Reyes' };
    list.mockResolvedValue(page([row({ claimant })]));
    session.isAdmin = true;
    const { unmount } = renderPage();
    expect(await screen.findByText('Claimant: Alice Reyes')).toBeInTheDocument();
    unmount();

    session.isAdmin = false;
    list.mockResolvedValue(page([row()]));
    renderPage();
    await screen.findByText('Blue umbrella');
    expect(screen.queryByText(/Claimant:/)).toBeNull();
  });

  it('shows an empty state with a way forward for students', async () => {
    list.mockResolvedValue(page([]));
    renderPage();
    expect(await screen.findByText('No messages yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse found items' })).toBeInTheDocument();
  });

  it('shows an error with retry when the inbox cannot load', async () => {
    list.mockRejectedValue(Object.assign(new Error('boom'), { status: 500 }));
    renderPage();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('pages through conversations', async () => {
    list.mockResolvedValue(page([row()], 45));
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Page 1 of 3');
    list.mockResolvedValue({ ...page([row({ claim_id: 'c5', item_title: 'Page two item' })], 45), page: 2 });
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Page two item')).toBeInTheDocument();
    expect(list).toHaveBeenLastCalledWith({ page: 2, pageSize: 20 }, expect.anything());
  });
});
