import React from 'react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

vi.mock('../../auth/CurrentUserProvider', () => ({ useCurrentUser: () => ({ user: { id: 'me' } }) }));
const list = vi.fn();
const send = vi.fn();
vi.mock('../../api/services/messagesService', () => ({
  listClaimMessages: (...a) => list(...a),
  sendClaimMessage: (...a) => send(...a),
}));

const { default: ClaimMessagesThread } = await import('./ClaimMessagesThread.jsx');

beforeEach(() => {
  list.mockReset();
  send.mockReset();
});

describe('ClaimMessagesThread', () => {
  it('shows an empty state and sends a trimmed message', async () => {
    list.mockResolvedValue([]);
    send.mockResolvedValue({
      id: 'm1',
      claim_id: 'c',
      sender_user_id: 'me',
      sender_role: 'student',
      content: 'hello',
      created_at: '2026-01-01T00:00:00Z',
    });
    const user = userEvent.setup();
    renderWithProviders(<ClaimMessagesThread claimId="c" />);
    expect(await screen.findByText('No messages yet.')).toBeInTheDocument();
    const send_ = screen.getByRole('button', { name: 'Send' });
    expect(send_).toBeDisabled();
    await user.type(screen.getByLabelText('Write a message'), '  hello  ');
    await user.click(send_);
    expect(send).toHaveBeenCalledWith('c', 'hello');
  });

  it('shows an error state with retry when messages cannot load', async () => {
    list.mockRejectedValue(Object.assign(new Error('boom'), { status: 500 }));
    renderWithProviders(<ClaimMessagesThread claimId="c" />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('replaces the composer with a notice when the claim is closed', async () => {
    list.mockResolvedValue([]);
    renderWithProviders(<ClaimMessagesThread claimId="c" closed />);
    expect(await screen.findByRole('note')).toHaveTextContent('closed');
    expect(screen.queryByLabelText('Write a message')).toBeNull();
  });
});
