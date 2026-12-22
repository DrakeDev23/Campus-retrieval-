import React from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const listPhotos = vi.fn();
const deletePhoto = vi.fn();
vi.mock('../../api/services/itemsService', () => ({
  listItemPhotos: (...a) => listPhotos(...a),
  deleteItemPhoto: (...a) => deletePhoto(...a),
  uploadItemPhoto: vi.fn(),
  setPrimaryPhoto: vi.fn(),
}));
vi.mock('../items/PresignedImage', () => ({ default: ({ alt }) => <img alt={alt} /> }));

const { default: ItemPhotoManager } = await import('./ItemPhotoManager.jsx');

beforeEach(() => {
  listPhotos.mockReset().mockResolvedValue([
    { id: 'p1', is_primary: true },
    { id: 'p2', is_primary: false },
  ]);
  deletePhoto.mockReset().mockResolvedValue(undefined);
});

describe('ItemPhotoManager', () => {
  it('shows a Delete button on every photo and deletes only after confirmation', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ItemPhotoManager itemId="i1" title="Dell laptop" />);
    const buttons = await screen.findAllByRole('button', { name: /^Delete photo \d/ });
    expect(buttons).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Delete photo 2' }));
    expect(deletePhoto).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete photo' }));
    await waitFor(() => expect(deletePhoto).toHaveBeenCalledWith('i1', 'p2'));
  });
});
