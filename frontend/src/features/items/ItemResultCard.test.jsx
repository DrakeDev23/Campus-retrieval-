import React from 'react';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';
import ItemResultCard from './ItemResultCard.jsx';

const item = {
  id: 'i1',
  title: 'Black phone',
  category: 'phone',
  item_status: 'active',
  description: 'Cracked',
  location_found_or_lost: 'Library',
  updated_at: '2026-01-01T00:00:00Z',
  is_sensitive: false,
};

describe('ItemResultCard', () => {
  it('links to the item and shows the title and location', () => {
    renderWithProviders(<ItemResultCard item={item} />);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/browse-found-items/i1');
    expect(screen.getByText('Library')).toBeInTheDocument();
    expect(screen.queryByText('Privacy shielded')).toBeNull();
  });

  it('badges items the server marks as sensitive, whatever their category label', () => {
    renderWithProviders(<ItemResultCard item={{ ...item, category: 'documents', is_sensitive: true }} />);
    expect(screen.getByText('Privacy shielded')).toBeInTheDocument();
  });
});
