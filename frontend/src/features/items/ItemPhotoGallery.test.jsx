import React from 'react';
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const state = { isAdmin: false };
vi.mock('../../auth/CurrentUserProvider', () => ({ useCurrentUser: () => state }));
const listItemPhotos = vi.fn();
vi.mock('../../api/services/itemsService', () => ({ listItemPhotos: (...args) => listItemPhotos(...args) }));

const { default: ItemPhotoGallery } = await import('./ItemPhotoGallery.jsx');

beforeEach(() => {
  listItemPhotos.mockReset();
  state.isAdmin = false;
});

describe('ItemPhotoGallery', () => {
  it('never requests photos of a sensitive item for a student', () => {
    renderWithProviders(<ItemPhotoGallery itemId="i1" title="ID card" privacyShield />);
    expect(screen.getByRole('note')).toHaveTextContent('Privacy Shield');
    expect(listItemPhotos).not.toHaveBeenCalled();
  });

  it('shows an empty state when an ordinary item has no photos', async () => {
    listItemPhotos.mockResolvedValue([]);
    renderWithProviders(<ItemPhotoGallery itemId="i1" title="Phone" />);
    expect(await screen.findByText('No photos for this item')).toBeInTheDocument();
  });

  it('shows an error with retry when loading fails', async () => {
    listItemPhotos.mockRejectedValue(Object.assign(new Error('x'), { status: 500 }));
    renderWithProviders(<ItemPhotoGallery itemId="i1" title="Phone" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Photos could not be loaded');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('lets an administrator load a sensitive item blurred, with a reveal control', async () => {
    state.isAdmin = true;
    listItemPhotos.mockResolvedValue([{ id: 'p1', is_primary: true, presigned_url: 'https://s3.example/p1.png', mime_type: 'image/png' }]);
    renderWithProviders(<ItemPhotoGallery itemId="i1" title="ID card" privacyShield />);
    expect(await screen.findByRole('button', { name: 'Reveal photo' })).toHaveAttribute('aria-pressed', 'false');
  });
});
