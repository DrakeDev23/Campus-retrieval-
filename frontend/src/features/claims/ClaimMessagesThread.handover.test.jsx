import React from 'react';
import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const session = vi.hoisted(() => ({ id: 'student-1' }));
vi.mock('../../auth/CurrentUserProvider', () => ({ useCurrentUser: () => ({ user: { id: session.id } }) }));
const list = vi.fn();
const getHandover = vi.fn();
vi.mock('../../api/services/messagesService', () => ({ listClaimMessages: (...a) => list(...a), sendClaimMessage: vi.fn() }));
vi.mock('../../api/services/handoverService', () => ({ getHandover: (...a) => getHandover(...a) }));

const { default: ClaimMessagesThread } = await import('./ClaimMessagesThread.jsx');

const qrMessage = (id, tokenId) => ({
  id,
  claim_id: 'c',
  sender_user_id: 'admin-1',
  sender_role: 'administrator',
  content: 'Your pickup QR code is ready. Show it at the lost-and-found desk together with your student ID.',
  kind: 'handover_qr',
  handover_token_id: tokenId,
  created_at: '2026-01-01T00:00:00Z',
});
const text = { id: 'm0', claim_id: 'c', sender_user_id: 'student-1', sender_role: 'student', content: 'Thank you', kind: 'text', handover_token_id: null, created_at: '2026-01-01T00:00:00Z' };
const status = (over) => ({ claim_id: 'c', state: 'active', token_id: 't2', issued_at: null, expires_at: '2030-01-04T00:00:00Z', qr_token: null, ...over });

beforeEach(() => {
  list.mockReset();
  getHandover.mockReset();
  session.id = 'student-1';
});

describe('ClaimMessagesThread with a pickup QR message', () => {
  it('shows the claimant the QR code inside the conversation', async () => {
    list.mockResolvedValue([text, qrMessage('m1', 't2')]);
    getHandover.mockResolvedValue(status({ qr_token: 'CLF2.handle.1893456000.sig' }));
    renderWithProviders(<ClaimMessagesThread claimId="c" />);
    const bubble = await screen.findByTestId('handover-qr-message');
    expect(await within(bubble).findByTitle('Your pickup QR code')).toBeInTheDocument();
    expect(within(bubble).getByText(/Show it at the desk with your student ID/)).toBeInTheDocument();
    expect(screen.getByText('Thank you')).toBeInTheDocument(); // ordinary messages are unchanged
    expect(document.body.textContent).not.toContain('CLF2.handle'); // the code is drawn, never written out
  });

  it('marks an older QR message as replaced once a newer code exists', async () => {
    list.mockResolvedValue([qrMessage('m1', 't1'), qrMessage('m2', 't2')]);
    getHandover.mockResolvedValue(status({ qr_token: 'CLF2.handle.1893456000.sig' }));
    renderWithProviders(<ClaimMessagesThread claimId="c" />);
    const bubbles = await screen.findAllByTestId('handover-qr-message');
    expect(await within(bubbles[0]).findByText(/replaced by a newer one/)).toBeInTheDocument();
    expect(within(bubbles[0]).queryByTitle('Your pickup QR code')).toBeNull();
    expect(await within(bubbles[1]).findByTitle('Your pickup QR code')).toBeInTheDocument();
  });

  it.each([
    ['expired', /has expired/],
    ['redeemed', /item was handed over/],
    ['revoked', /no longer valid/],
  ])('shows no code once it is %s', async (state, expected) => {
    list.mockResolvedValue([qrMessage('m1', 't2')]);
    getHandover.mockResolvedValue(status({ state }));
    renderWithProviders(<ClaimMessagesThread claimId="c" />);
    const bubble = await screen.findByTestId('handover-qr-message');
    expect(await within(bubble).findByText(expected)).toBeInTheDocument();
    expect(within(bubble).queryByTitle('Your pickup QR code')).toBeNull();
  });

  it('shows staff only the status, never a code', async () => {
    session.id = 'admin-1';
    list.mockResolvedValue([qrMessage('m1', 't2')]);
    getHandover.mockResolvedValue(status({ qr_token: null }));
    renderWithProviders(<ClaimMessagesThread claimId="c" />);
    const bubble = await screen.findByTestId('handover-qr-message');
    expect(await within(bubble).findByText(/QR code sent\. Valid until/)).toBeInTheDocument();
    expect(within(bubble).queryByTitle('Your pickup QR code')).toBeNull();
  });
});
