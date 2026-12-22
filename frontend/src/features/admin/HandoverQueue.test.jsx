import React from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const features = vi.hoisted(() => ({ pickup_pin: true }));
const listItems = vi.fn();
const updateItemStatus = vi.fn();
const listItemClaims = vi.fn();
const getHandover = vi.fn();
vi.mock('../../api/services/itemsService', () => ({ listItems: (...a) => listItems(...a), updateItemStatus: (...a) => updateItemStatus(...a) }));
vi.mock('../../api/services/claimsService', () => ({ listItemClaims: (...a) => listItemClaims(...a) }));
vi.mock('../../api/services/handoverService', () => ({
  getHandover: (...a) => getHandover(...a),
  sendHandoverQr: vi.fn(),
  scanHandover: vi.fn(),
  confirmHandover: vi.fn(),
}));
vi.mock('../../api/services/featuresService', () => ({ getFeatures: () => Promise.resolve({ pickup_pin: features.pickup_pin }) }));
vi.mock('../../api/services/pickupPinService', () => ({
  getPickupPinStatus: () => Promise.resolve({ state: 'not_issued', claim_id: 'c1' }),
  verifyPickupPin: vi.fn(),
}));

const { default: HandoverQueue } = await import('./HandoverQueue.jsx');

const item = { id: 'i1', title: 'Dell laptop', category: 'electronics', location_found_or_lost: 'canteen', updated_at: '2026-01-01T00:00:00Z' };
const claim = {
  id: 'c1',
  claim_status: 'approved',
  pickup_reference: 'ABCDE-FGHIJ',
  claimant: { first_name: 'Del', last_name: 'Noval', email: 'del@campus.edu', student_id: '2024000111' },
};

beforeEach(() => {
  features.pickup_pin = true;
  listItems.mockReset().mockResolvedValue({ items: [item], page: 1, page_size: 20, total: 1 });
  updateItemStatus.mockReset().mockResolvedValue({});
  listItemClaims.mockReset().mockResolvedValue([claim]);
  getHandover.mockReset().mockResolvedValue({ claim_id: 'c1', state: 'not_sent', token_id: null, qr_token: null });
});

describe('HandoverQueue', () => {
  it('always offers QR scanning, even when nothing is waiting', async () => {
    listItems.mockResolvedValue({ items: [], page: 1, page_size: 20, total: 0 });
    renderWithProviders(<HandoverQueue />);
    expect(await screen.findByRole('heading', { name: 'Scan pickup QR code' })).toBeInTheDocument();
    expect(await screen.findByText('Nothing awaiting pickup')).toBeInTheDocument();
  });

  it('lets staff send the pickup QR from the card', async () => {
    renderWithProviders(<HandoverQueue />);
    const card = (await screen.findByText('Dell laptop')).closest('li');
    expect(await within(card).findByText('Pickup QR not sent yet')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Send pickup QR code' })).toBeInTheDocument();
  });

  it('shows the legacy PIN form only while the PIN flag is on', async () => {
    renderWithProviders(<HandoverQueue />);
    const card = (await screen.findByText('Dell laptop')).closest('li');
    expect(await within(card).findByRole('button', { name: /Verify PIN/ })).toBeInTheDocument();
  });

  it('hides the PIN form and its wording when the flag is off', async () => {
    features.pickup_pin = false;
    renderWithProviders(<HandoverQueue />);
    const card = (await screen.findByText('Dell laptop')).closest('li');
    await within(card).findByText('Pickup QR not sent yet');
    expect(within(card).queryByRole('button', { name: /Verify PIN/ })).toBeNull();
    expect(screen.queryByText(/legacy 6-digit PIN/)).toBeNull();
  });

  it('manual handover needs the physical ID check and a reason, and sends both', async () => {
    const user = userEvent.setup();
    renderWithProviders(<HandoverQueue />);
    const card = (await screen.findByText('Dell laptop')).closest('li');
    await within(card).findByText('Pickup QR not sent yet');
    await user.click(within(card).getByRole('button', { name: 'Manual handover (no QR)' }));

    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Item handed over' });
    expect(confirm).toBeDisabled();

    await user.click(within(dialog).getByRole('checkbox', { name: /physical student ID/ }));
    expect(confirm).toBeDisabled(); // still needs a reason
    await user.type(within(dialog).getByLabelText(/Reason for manual handover/), '  Phone is broken  ');
    expect(confirm).toBeEnabled();
    await user.click(confirm);

    await waitFor(() => expect(updateItemStatus).toHaveBeenCalledWith('i1', { itemStatus: 'resolved', note: 'Phone is broken', idVerified: true }));
  });

  it('a reason alone is not enough', async () => {
    const user = userEvent.setup();
    renderWithProviders(<HandoverQueue />);
    const card = (await screen.findByText('Dell laptop')).closest('li');
    await within(card).findByText('Pickup QR not sent yet');
    await user.click(within(card).getByRole('button', { name: 'Manual handover (no QR)' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Reason for manual handover/), 'Phone is broken');
    expect(within(dialog).getByRole('button', { name: 'Item handed over' })).toBeDisabled();
    expect(updateItemStatus).not.toHaveBeenCalled();
  });
});
