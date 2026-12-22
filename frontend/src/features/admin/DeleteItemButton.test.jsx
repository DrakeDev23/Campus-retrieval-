import React from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';
import { ApiError } from '../../api/errors';

const deleteItem = vi.fn();
vi.mock('../../api/services/itemsService', () => ({ deleteItem: (...a) => deleteItem(...a) }));

const { default: DeleteItemButton } = await import('./DeleteItemButton.jsx');
const { default: ItemResultCard } = await import('../items/ItemResultCard.jsx');

const item = { id: 'i1', title: 'dell laptop', category: 'electronics', item_status: 'active', location_found_or_lost: 'canteen', updated_at: '2026-01-01T00:00:00Z' };

beforeEach(() => {
  deleteItem.mockReset().mockResolvedValue(undefined);
});

describe('DeleteItemButton', () => {
  it('asks first, then deletes and reports back', async () => {
    const onDeleted = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<DeleteItemButton item={item} onDeleted={onDeleted} />);
    await user.click(screen.getByRole('button', { name: 'Delete dell laptop' }));
    expect(deleteItem).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/its photos are deleted/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Delete item' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(item));
    expect(deleteItem).toHaveBeenCalledWith('i1');
  });

  it('cancel keeps the item', async () => {
    const user = userEvent.setup();
    renderWithProviders(<DeleteItemButton item={item} />);
    await user.click(screen.getByRole('button', { name: 'Delete dell laptop' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(deleteItem).not.toHaveBeenCalled();
  });

  it('explains why an item with an open claim cannot be deleted', async () => {
    const refusal = new ApiError({
      status: 409,
      message: 'This item has 1 open claim. Reject the pending claims, or finish or release the approved one, before deleting it.',
      details: { reason: 'open_claims' },
    });
    deleteItem.mockImplementation(() => Promise.reject(refusal));
    const onDeleted = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<DeleteItemButton item={item} onDeleted={onDeleted} />);
    await user.click(screen.getByRole('button', { name: 'Delete dell laptop' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete item' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/1 open claim/);
    expect(onDeleted).not.toHaveBeenCalled();
  });
});

describe('ItemResultCard admin actions', () => {
  it('admins get View (the card), Manage and Delete', () => {
    renderWithProviders(<ItemResultCard item={item} isAdmin />);
    expect(screen.getByRole('link', { name: /^Electronics/ })).toHaveAttribute('href', '/browse-found-items/i1');
    expect(screen.getByRole('link', { name: 'Manage dell laptop' })).toHaveAttribute('href', '/admin/items/i1');
    expect(screen.getByRole('button', { name: 'Delete dell laptop' })).toBeInTheDocument();
  });

  it('students get neither', () => {
    renderWithProviders(<ItemResultCard item={item} />);
    expect(screen.queryByRole('link', { name: /Manage/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Delete/ })).toBeNull();
  });
});
