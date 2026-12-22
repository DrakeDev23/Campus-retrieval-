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
    expect(screen.getAllByRole('link')[0]).toHaveAttribute('href', '/browse-found-items/i1');
    expect(screen.getByText('Library')).toBeInTheDocument();
    expect(screen.queryByText('Privacy shielded')).toBeNull();
  });

  it('badges items the server marks as sensitive, whatever their category label', () => {
    renderWithProviders(<ItemResultCard item={{ ...item, category: 'documents', is_sensitive: true }} />);
    expect(screen.getByText('Privacy shielded')).toBeInTheDocument();
  });

  it('offers Claim Item to students, linking to the claim form', () => {
    renderWithProviders(<ItemResultCard item={item} />);
    expect(screen.getByRole('link', { name: /claim item/i })).toHaveAttribute('href', '/browse-found-items/i1/claim');
    expect(screen.queryByText('Your Report')).toBeNull();
  });

  it('disables the claim button when the student already has an active claim', () => {
    renderWithProviders(<ItemResultCard item={item} hasActiveClaim />);
    const button = screen.getByRole('button', { name: 'Claim submitted: Black phone' });
    expect(button).toBeDisabled();
    expect(screen.queryByRole('link', { name: /claim item/i })).toBeNull();
  });

  it('shows Your Report, not Claim Item, to the student who reported it', () => {
    renderWithProviders(<ItemResultCard item={{ ...item, is_own_report: true }} />);
    expect(screen.getByText('Your Report')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /claim item/i })).toBeNull();
  });

  it('shows management actions to admins and no Claim Item', () => {
    renderWithProviders(<ItemResultCard item={item} isAdmin />);
    expect(screen.queryByRole('link', { name: /claim item/i })).toBeNull();
    expect(screen.getByRole('link', { name: /manage black phone/i })).toBeInTheDocument();
  });

  it('does not offer a claim on an item that is no longer active', () => {
    renderWithProviders(<ItemResultCard item={{ ...item, item_status: 'claimed' }} />);
    expect(screen.queryByRole('link', { name: /claim item/i })).toBeNull();
  });
});
