import React from 'react';
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const listMyLostItems = vi.hoisted(() => vi.fn());
vi.mock('../../api/services/lostItemsService', () => ({
  listMyLostItems,
}));

const { default: MyLostReportsList } = await import('./MyLostReportsList.jsx');

const report = (over = {}) => ({
  id: 'lost-1',
  title: 'Tumbler AWS black',
  category: 'bottles',
  description: 'Black tumbler with a sticker.',
  last_known_location: 'Athletic Gymnasium',
  date_lost: '2026-12-23',
  status: 'open',
  created_at: '2026-12-23T00:00:00Z',
  updated_at: '2026-12-23T00:00:00Z',
  is_mine: true,
  photo: null,
  ...over,
});

beforeEach(() => {
  listMyLostItems.mockReset();
});

describe('MyLostReportsList', () => {
  it('lists the student\'s own lost items with a link to the report', async () => {
    listMyLostItems.mockResolvedValue({ items: [report()], total: 1, page: 1, page_size: 5 });

    renderWithProviders(<MyLostReportsList />);

    expect(await screen.findByRole('link', { name: 'Tumbler AWS black' })).toHaveAttribute('href', '/lost-items/lost-1');
    expect(screen.getByRole('link', { name: 'View details for Tumbler AWS black' })).toHaveAttribute('href', '/lost-items/lost-1');
    expect(screen.getByRole('status', { name: 'Status: Open' })).toBeInTheDocument();
  });

  it('shows an empty state with a way to report a lost item', async () => {
    listMyLostItems.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 5 });

    renderWithProviders(<MyLostReportsList />);

    expect(await screen.findByText(/haven't reported any lost items yet/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Report a lost item' })).toHaveAttribute('href', '/lost-items/new');
  });
});
