import React from 'react';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const session = vi.hoisted(() => ({ isAdmin: false }));
const features = vi.hoisted(() => ({ pickup_pin: true }));
vi.mock('../../auth/CurrentUserProvider', () => ({ useCurrentUser: () => ({ user: { id: 'u1' }, isAdmin: session.isAdmin }) }));
const getClaim = vi.fn();
const getHandover = vi.fn();
vi.mock('../../api/services/claimsService', () => ({ getClaim: (...a) => getClaim(...a), withdrawClaim: vi.fn() }));
vi.mock('../../api/services/handoverService', () => ({ getHandover: (...a) => getHandover(...a), sendHandoverQr: vi.fn() }));
vi.mock('../../api/services/featuresService', () => ({ getFeatures: () => Promise.resolve({ pickup_pin: features.pickup_pin }) }));
vi.mock('./ClaimMessagesThread', () => ({ default: () => <div>thread</div> }));
vi.mock('./ClaimTimeline', () => ({ default: () => <div>timeline</div> }));
vi.mock('./PickupPinCard', () => ({ default: () => <section aria-label="legacy pin card">PIN card</section> }));

const { default: ClaimDetailPage } = await import('./ClaimDetailPage.jsx');

const claim = (over) => ({
  id: 'c1',
  item_id: 'i1',
  claimant_user_id: 'u1',
  claim_status: 'approved',
  claim_message: 'mine',
  submitted_at: '2026-01-01T00:00:00Z',
  item: { id: 'i1', title: 'Dell laptop', category: 'electronics', item_status: 'claimed' },
  claimant: { first_name: 'Del', last_name: 'Noval', email: 'del@campus.edu' },
  ...over,
});
const active = { claim_id: 'c1', state: 'active', token_id: 't1', expires_at: '2030-01-04T00:00:00Z', qr_token: 'CLF2.h.1893456000.sig' };

const renderPage = () =>
  renderWithProviders(
    <Routes>
      <Route path="/claims/:claimId" element={<ClaimDetailPage />} />
    </Routes>,
    { route: '/claims/c1' },
  );

beforeEach(() => {
  session.isAdmin = false;
  features.pickup_pin = true;
  getClaim.mockReset().mockResolvedValue(claim());
  getHandover.mockReset().mockResolvedValue(active);
});

describe('ClaimDetailPage pickup', () => {
  it('shows the claimant their QR code as the primary pickup method, before the legacy PIN card', async () => {
    renderPage();
    expect(await screen.findByTitle('Your pickup QR code')).toBeInTheDocument();
    const html = document.body.innerHTML;
    expect(html.indexOf('Pickup QR code')).toBeLessThan(html.indexOf('PIN card'));
    expect(await screen.findByLabelText('legacy pin card')).toBeInTheDocument();
  });

  it('removes the PIN card entirely when the PIN flag is off', async () => {
    features.pickup_pin = false;
    renderPage();
    await screen.findByTitle('Your pickup QR code');
    expect(screen.queryByLabelText('legacy pin card')).toBeNull();
  });

  it('never shows a QR code to an administrator, only the send control', async () => {
    session.isAdmin = true;
    getClaim.mockResolvedValue(claim({ claimant_user_id: 'someone-else' }));
    getHandover.mockResolvedValue({ ...active, qr_token: null });
    renderPage();
    expect(await screen.findByRole('button', { name: 'Send a new QR code' })).toBeInTheDocument();
    expect(screen.queryByTitle(/QR code/)).toBeNull();
    expect(screen.queryByLabelText('legacy pin card')).toBeNull();
  });

  it('shows no pickup section on a pending claim', async () => {
    getClaim.mockResolvedValue(claim({ claim_status: 'pending_review' }));
    renderPage();
    await screen.findByRole('heading', { name: 'Dell laptop' });
    expect(screen.queryByRole('heading', { name: 'Pickup QR code' })).toBeNull();
    expect(screen.queryByLabelText('legacy pin card')).toBeNull();
  });
});
