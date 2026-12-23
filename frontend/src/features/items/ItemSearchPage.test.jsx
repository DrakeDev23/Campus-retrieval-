import React from 'react';
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const session = vi.hoisted(() => ({ current: { isAdmin: false, isStudent: true } }));
vi.mock('../../auth/CurrentUserProvider', () => ({ useCurrentUser: () => session.current }));
const listItems = vi.fn();
const listMyClaims = vi.fn();
vi.mock('../../api/services/itemsService', () => ({ listItems: (...a) => listItems(...a) }));
vi.mock('../../api/services/usersService', () => ({ listMyClaims: (...a) => listMyClaims(...a) }));

const { default: ItemSearchPage } = await import('./ItemSearchPage.jsx');

const item = {
  id: 'i1',
  title: 'Black Smartphone',
  category: 'phone',
  item_status: 'active',
  description: 'Cracked case',
  location_found_or_lost: 'Library',
  updated_at: '2026-01-01T00:00:00Z',
  is_sensitive: false,
};

beforeEach(() => {
  session.current = { isAdmin: false, isStudent: true };
  listItems.mockReset().mockResolvedValue({ items: [item], total: 1, page: 1, page_size: 6 });
  listMyClaims.mockReset();
});

describe('ItemSearchPage active claims', () => {
  it('shows a disabled Claim submitted button for an item the student already claimed', async () => {
    listMyClaims.mockResolvedValue({ items: [{ id: 'c1', item_id: 'i1', claim_status: 'pending_review' }] });

    renderWithProviders(<ItemSearchPage />, { route: '/browse-found-items' });

    const button = await screen.findByRole('button', { name: 'Claim submitted: Black Smartphone' });
    expect(button).toBeDisabled();
    expect(screen.queryByRole('link', { name: 'Claim Item: Black Smartphone' })).toBeNull();
  });

  it('allows claiming again when the previous claim was rejected or withdrawn', async () => {
    listMyClaims.mockResolvedValue({ items: [{ id: 'c1', item_id: 'i1', claim_status: 'withdrawn' }] });

    renderWithProviders(<ItemSearchPage />, { route: '/browse-found-items' });

    expect(await screen.findByRole('link', { name: 'Claim Item: Black Smartphone' })).toHaveAttribute(
      'href',
      '/browse-found-items/i1/claim',
    );
  });

  it('lets anonymous visitors browse and offers Claim Item without loading personal claims', async () => {
    session.current = { isAdmin: false, isStudent: false, user: null };

    renderWithProviders(<ItemSearchPage />, { route: '/browse-found-items' });

    expect(await screen.findByRole('link', { name: 'Claim Item: Black Smartphone' })).toHaveAttribute(
      'href',
      '/browse-found-items/i1/claim',
    );
    expect(screen.getByRole('link', { name: 'Back to catalog' })).toHaveAttribute('href', '/catalog');
    expect(listMyClaims).not.toHaveBeenCalled();
  });
});
