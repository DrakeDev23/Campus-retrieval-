import React from 'react';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const getItem = vi.fn();
const listMyClaims = vi.fn();
const createClaim = vi.fn();
vi.mock('../../api/services/itemsService', () => ({ getItem: (...a) => getItem(...a) }));
vi.mock('../../api/services/usersService', () => ({ listMyClaims: (...a) => listMyClaims(...a) }));
vi.mock('../../api/services/claimsService', () => ({ createClaim: (...a) => createClaim(...a) }));

const { default: ClaimItemPage } = await import('./ClaimItemPage.jsx');

const item = {
  id: 'i1',
  title: 'Black Smartphone',
  category: 'phone',
  item_status: 'active',
  location_found_or_lost: 'Library',
  found_date: '2026-01-01',
};

const renderPage = () =>
  renderWithProviders(
    <Routes>
      <Route path="/browse-found-items/:itemId/claim" element={<ClaimItemPage />} />
      <Route path="/claims/:claimId" element={<p>claim detail</p>} />
    </Routes>,
    { route: '/browse-found-items/i1/claim' },
  );

beforeEach(() => {
  getItem.mockReset().mockResolvedValue(item);
  listMyClaims.mockReset();
  createClaim.mockReset();
});

describe('ClaimItemPage active claim check', () => {
  it.each(['pending_review', 'approved'])('blocks the form when a %s claim already exists', async (status) => {
    listMyClaims.mockResolvedValue({ items: [{ id: 'c1', item_id: 'i1', claim_status: status }] });

    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('You already have an active claim on this item.');
    expect(screen.getByRole('link', { name: 'Open my claim' })).toHaveAttribute('href', '/claims/c1');
    expect(screen.queryByRole('button', { name: 'Submit claim' })).toBeNull();
  });

  it.each(['rejected', 'withdrawn'])('shows the form again after a %s claim', async (status) => {
    listMyClaims.mockResolvedValue({ items: [{ id: 'c1', item_id: 'i1', claim_status: status }] });

    renderPage();

    expect(await screen.findByRole('button', { name: 'Submit claim' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
