import React from 'react';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const session = vi.hoisted(() => ({ isAdmin: false }));
vi.mock('../../auth/CurrentUserProvider', () => ({ useCurrentUser: () => ({ isAdmin: session.isAdmin, user: { id: 'me' } }) }));
const getClaim = vi.fn();
vi.mock('../../api/services/claimsService', () => ({ getClaim: (...a) => getClaim(...a) }));
vi.mock('../../api/services/handoverService', () => ({ getHandover: () => Promise.resolve({ claim_id: 'c1', state: 'not_sent', token_id: null, qr_token: null }), sendHandoverQr: vi.fn() }));
vi.mock('../claims/ClaimMessagesThread', () => ({
  default: ({ claimId, closed }) => <div data-testid="thread" data-claim={claimId} data-closed={String(closed)} />,
}));

const { default: ClaimChatPage } = await import('./ClaimChatPage.jsx');

const claim = (over = {}) => ({
  id: 'c1',
  item_id: 'i1',
  claim_status: 'pending_review',
  claim_message: 'SECRET CLAIM TEXT',
  submitted_at: '2026-01-01T00:00:00Z',
  item: { id: 'i1', title: 'Dell laptop', item_status: 'active' },
  claimant: { first_name: 'Alice', last_name: 'Reyes', email: 'a@campus.edu' },
  ...over,
});

const renderChat = () =>
  renderWithProviders(
    <Routes>
      <Route path="/messages/:claimId" element={<ClaimChatPage />} />
    </Routes>,
    { route: '/messages/c1' },
  );

beforeEach(() => {
  getClaim.mockReset();
  session.isAdmin = false;
});

describe('ClaimChatPage', () => {
  it('shows only the chat for a student, with item and claim shortcuts', async () => {
    getClaim.mockResolvedValue(claim());
    renderChat();
    expect(await screen.findByRole('heading', { name: 'Dell laptop' })).toBeInTheDocument();
    expect(screen.getByTestId('thread')).toHaveAttribute('data-claim', 'c1');
    // none of the claim-page sections
    expect(screen.queryByText('SECRET CLAIM TEXT')).toBeNull();
    expect(screen.queryByText('Status history')).toBeNull();
    expect(screen.queryByText('Withdraw claim')).toBeNull();
    expect(screen.getByRole('link', { name: 'View item' })).toHaveAttribute('href', '/browse-found-items/i1');
    expect(screen.getByRole('link', { name: 'View claim details' })).toHaveAttribute('href', '/claims/c1');
    expect(screen.getByRole('link', { name: /Back to messages/ })).toHaveAttribute('href', '/messages');
    expect(screen.queryByText(/Claimant:/)).toBeNull();
  });

  it('gives administrators Manage item and the claimant name', async () => {
    session.isAdmin = true;
    getClaim.mockResolvedValue(claim({ item: { id: 'i1', title: 'Dell laptop', item_status: 'claimed' } }));
    renderChat();
    expect(await screen.findByRole('link', { name: 'Manage item' })).toHaveAttribute('href', '/admin/items/i1');
    expect(screen.getByText('Claimant: Alice Reyes')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'View item' })).toBeNull();
  });

  it('hides the item link from students once the item is no longer listed', async () => {
    getClaim.mockResolvedValue(claim({ item: { id: 'i1', title: 'Dell laptop', item_status: 'claimed' } }));
    renderChat();
    await screen.findByRole('heading', { name: 'Dell laptop' });
    expect(screen.queryByRole('link', { name: 'View item' })).toBeNull();
    expect(screen.getByRole('link', { name: 'View claim details' })).toBeInTheDocument();
  });

  it('closes the thread for withdrawn and closed claims', async () => {
    getClaim.mockResolvedValue(claim({ claim_status: 'withdrawn' }));
    renderChat();
    expect(await screen.findByTestId('thread')).toHaveAttribute('data-closed', 'true');
  });

  it('shows the error (e.g. someone else\'s claim) with a way back instead of a thread', async () => {
    getClaim.mockRejectedValue(Object.assign(new Error('forbidden'), { status: 403 }));
    renderChat();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByTestId('thread')).toBeNull();
    expect(screen.getByRole('link', { name: /Back to messages/ })).toBeInTheDocument();
  });

  it('lets an administrator send the pickup QR from the conversation, but only for an approved claim', async () => {
    session.isAdmin = true;
    getClaim.mockResolvedValue(claim({ claim_status: 'approved' }));
    const { unmount } = renderChat();
    expect(await screen.findByRole('button', { name: 'Send pickup QR code' })).toBeInTheDocument();
    unmount();

    getClaim.mockResolvedValue(claim({ claim_status: 'pending_review' }));
    renderChat();
    await screen.findByRole('heading', { name: 'Dell laptop' });
    expect(screen.queryByRole('button', { name: /Send/ })).toBeNull();
  });

  it('never offers the send button to a student', async () => {
    getClaim.mockResolvedValue(claim({ claim_status: 'approved' }));
    renderChat();
    await screen.findByRole('heading', { name: 'Dell laptop' });
    expect(screen.queryByRole('button', { name: /Send/ })).toBeNull();
  });
});
