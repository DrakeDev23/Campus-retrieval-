import React from 'react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const session = vi.hoisted(() => ({ current: { isStudent: true, isAdmin: false, user: { id: 'me' } } }));
vi.mock('../../auth/CurrentUserProvider', () => ({ useCurrentUser: () => session.current }));
const getItem = vi.fn();
const myClaims = vi.fn();
vi.mock('../../api/services/itemsService', () => ({ getItem: (...a) => getItem(...a), getItemPhotos: () => Promise.resolve([]), listItemPhotos: () => Promise.resolve([]) }));
vi.mock('../../api/services/usersService', () => ({ listMyClaims: (...a) => myClaims(...a) }));
vi.mock('./ItemPhotoGallery', () => ({ default: () => null }));

const { default: ItemDetailPage } = await import('./ItemDetailPage.jsx');

const item = { id: 'i1', title: 'Umbrella', category: 'other', item_status: 'active', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
const claim = (status) => ({ id: 'c1', item_id: 'i1', claim_status: status });
const renderPage = () =>
  renderWithProviders(
    <Routes>
      <Route path="/browse-found-items/:itemId" element={<ItemDetailPage />} />
      <Route path="/browse-found-items/:itemId/claim" element={<p>claim form</p>} />
    </Routes>,
    { route: '/browse-found-items/i1' },
  );

beforeEach(() => {
  session.current = { isStudent: true, isAdmin: false, user: { id: 'me' } };
  getItem.mockReset().mockResolvedValue(item);
  myClaims.mockReset();
});

describe('ItemDetailPage claim button', () => {
  it.each(['pending_review', 'approved'])('is disabled while the student has a %s claim', async (status) => {
    myClaims.mockResolvedValue({ items: [claim(status)] });
    renderPage();
    const button = await screen.findByRole('button', { name: 'Claim submitted' });
    expect(button).toBeDisabled();
    expect(screen.getByRole('link', { name: 'View my claim' })).toHaveAttribute('href', '/claims/c1');
    expect(screen.queryByRole('link', { name: 'Claim Item' })).toBeNull();
  });

  it.each(['rejected', 'withdrawn'])('is clickable again after the claim was %s', async (status) => {
    myClaims.mockResolvedValue({ items: [claim(status)] });
    const user = userEvent.setup();
    renderPage();
    const link = await screen.findByRole('link', { name: 'Claim Item' });
    expect(link).toHaveAttribute('href', '/browse-found-items/i1/claim');
    await user.click(link);
    expect(await screen.findByText('claim form')).toBeInTheDocument();
  });

  it('ignores active claims on other items', async () => {
    myClaims.mockResolvedValue({ items: [{ ...claim('pending_review'), item_id: 'other' }] });
    renderPage();
    expect(await screen.findByRole('link', { name: 'Claim Item' })).toBeInTheDocument();
  });

  it('shows Your Report instead of a claim button to the reporter', async () => {
    getItem.mockResolvedValue({ ...item, is_own_report: true });
    myClaims.mockResolvedValue({ items: [] });
    renderPage();
    expect(await screen.findByText('Your Report')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Claim Item' })).toBeNull();
  });

  it('offers Claim Item to anonymous visitors without loading personal claims', async () => {
    session.current = { isStudent: false, isAdmin: false, user: null };
    getItem.mockResolvedValue({ ...item, is_own_report: false });
    renderPage();
    expect(await screen.findByRole('link', { name: 'Claim Item' })).toHaveAttribute('href', '/browse-found-items/i1/claim');
    expect(myClaims).not.toHaveBeenCalled();
  });
});
