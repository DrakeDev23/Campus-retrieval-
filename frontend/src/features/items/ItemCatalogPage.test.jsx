import React from 'react';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';
import ItemCatalogPage from './ItemCatalogPage.jsx';

describe('ItemCatalogPage', () => {
  it('offers both the lost and found item catalogs', () => {
    renderWithProviders(<ItemCatalogPage />, { route: '/catalog' });
    expect(screen.getByRole('heading', { name: 'Browse Item Catalog' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse Lost Items Catalog' })).toHaveAttribute('href', '/lost-items');
    expect(screen.getByRole('link', { name: 'Browse Found Items Catalog' })).toHaveAttribute('href', '/browse-found-items');
    expect(screen.getByRole('link', { name: 'Back to Home' })).toHaveAttribute('href', '/');
    expect(screen.getByText(/anyone can browse the catalogs/i)).toBeInTheDocument();
  });
});
