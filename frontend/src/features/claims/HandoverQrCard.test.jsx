import React from 'react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';
import { ApiError } from '../../api/errors';

const getHandover = vi.fn();
const send = vi.fn();
vi.mock('../../api/services/handoverService', () => ({ getHandover: (...a) => getHandover(...a), sendHandoverQr: (...a) => send(...a) }));

const { default: HandoverQrCard } = await import('./HandoverQrCard.jsx');

const claim = { id: 'c1', claim_status: 'approved' };
const status = (over) => ({ claim_id: 'c1', state: 'not_sent', token_id: null, issued_at: null, expires_at: null, qr_token: null, ...over });

beforeEach(() => {
  getHandover.mockReset();
  send.mockReset();
});

describe('HandoverQrCard (claimant)', () => {
  it('shows the QR code, its expiry and what to bring while the code is active', async () => {
    getHandover.mockResolvedValue(status({ state: 'active', token_id: 't1', expires_at: '2030-01-04T00:00:00Z', qr_token: 'CLF2.handle.1893456000.sig' }));
    renderWithProviders(<HandoverQrCard claim={claim} isClaimant isAdmin={false} />);
    expect(await screen.findByTitle('Your pickup QR code')).toBeInTheDocument();
    expect(screen.getByText(/together with your student ID/)).toBeInTheDocument();
    expect(screen.getByText(/Valid until/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Send/ })).toBeNull(); // students cannot send codes
    expect(screen.queryByText('CLF2.handle.1893456000.sig')).toBeNull(); // the code is drawn, never printed
  });

  it.each([
    ['not_sent', /have not sent a pickup QR code yet/],
    ['expired', /has expired/],
    ['revoked', /replaced by a newer one/],
    ['redeemed', /item was handed over/],
    ['inactive', /no longer be used/],
  ])('shows no QR code when the state is %s', async (state, text) => {
    getHandover.mockResolvedValue(status({ state, token_id: 't1' }));
    renderWithProviders(<HandoverQrCard claim={claim} isClaimant isAdmin={false} />);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByTitle('Your pickup QR code')).toBeNull();
  });
});

describe('HandoverQrCard (administrator)', () => {
  it('sends the first code, never shows it, and refreshes the status', async () => {
    getHandover.mockResolvedValue(status());
    send.mockResolvedValue(status({ state: 'active', token_id: 't1' }));
    const user = userEvent.setup();
    renderWithProviders(<HandoverQrCard claim={claim} isClaimant={false} isAdmin />);
    await user.click(await screen.findByRole('button', { name: 'Send pickup QR code' }));
    expect(send).toHaveBeenCalledWith('c1');
    expect(await screen.findByText('QR code sent in the claim messages.')).toBeInTheDocument();
    expect(screen.queryByTitle(/QR code/)).toBeNull();
  });

  it('asks before replacing an active code, because that revokes the old one', async () => {
    getHandover.mockResolvedValue(status({ state: 'active', token_id: 't1', expires_at: '2030-01-04T00:00:00Z' }));
    send.mockResolvedValue(status({ state: 'active', token_id: 't2' }));
    const user = userEvent.setup();
    renderWithProviders(<HandoverQrCard claim={claim} isClaimant={false} isAdmin />);
    await user.click(await screen.findByRole('button', { name: 'Send a new QR code' }));
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByText(/previous QR code stops working immediately/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send new code' }));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  });

  it('offers no send button on a claim that is not approved or already handed over', async () => {
    getHandover.mockResolvedValue(status({ state: 'redeemed' }));
    const { unmount } = renderWithProviders(<HandoverQrCard claim={claim} isClaimant={false} isAdmin />);
    await screen.findByText(/item was handed over/);
    expect(screen.queryByRole('button', { name: /Send/ })).toBeNull();
    unmount();

    getHandover.mockResolvedValue(status());
    renderWithProviders(<HandoverQrCard claim={{ ...claim, claim_status: 'pending_review' }} isClaimant={false} isAdmin />);
    await screen.findByText(/have not sent/);
    expect(screen.queryByRole('button', { name: /Send/ })).toBeNull();
  });

  it('shows the server refusal when sending fails (for example, conflict of interest)', async () => {
    getHandover.mockResolvedValue(status());
    send.mockRejectedValue(new ApiError({ status: 403, message: 'You cannot act as staff on your own claim. Another administrator must handle it.', details: { reason: 'own_claim' } }));
    const user = userEvent.setup();
    renderWithProviders(<HandoverQrCard claim={claim} isClaimant={false} isAdmin />);
    await user.click(await screen.findByRole('button', { name: 'Send pickup QR code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/own claim/);
  });
});
