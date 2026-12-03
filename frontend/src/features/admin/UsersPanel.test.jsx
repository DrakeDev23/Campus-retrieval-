import React from 'react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

vi.mock('../../auth/CurrentUserProvider', () => ({ useCurrentUser: () => ({ user: { id: 'admin-1' } }) }));
const listUsers = vi.fn();
const setUserActive = vi.fn();
vi.mock('../../api/services/usersService', () => ({
  listUsers: (...a) => listUsers(...a),
  setUserActive: (...a) => setUserActive(...a),
}));

const { default: UsersPanel } = await import('./UsersPanel.jsx');

const page = (items) => ({ items, page: 1, page_size: 20, total: items.length });
const alice = {
  id: 'u1',
  email: 'alice@campus.edu',
  first_name: 'Alice',
  last_name: 'A',
  role: 'student',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
};
const me = {
  id: 'admin-1',
  email: 'desk@campus.edu',
  first_name: null,
  last_name: null,
  role: 'administrator',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
};

beforeEach(() => {
  listUsers.mockReset();
  setUserActive.mockReset();
});

describe('UsersPanel', () => {
  it('shows a loading state, then the accounts, and no action on the signed-in admin', async () => {
    listUsers.mockResolvedValue(page([alice, me]));
    renderWithProviders(<UsersPanel />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'User accounts' });
    expect(within(table).getByRole('button', { name: 'Deactivate Alice A' })).toBeInTheDocument();
    expect(within(table).getAllByRole('button')).toHaveLength(1);
    expect(within(table).getByText('You')).toBeInTheDocument();
  });

  it('asks for confirmation before deactivating, then calls the API', async () => {
    listUsers.mockResolvedValue(page([alice]));
    setUserActive.mockResolvedValue({ ...alice, is_active: false });
    const user = userEvent.setup();
    renderWithProviders(<UsersPanel />);
    await user.click(await screen.findByRole('button', { name: 'Deactivate Alice A' }));
    expect(setUserActive).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Deactivate' }));
    expect(setUserActive).toHaveBeenCalledWith('u1', false);
    expect(await screen.findByText('alice@campus.edu was deactivated.')).toBeInTheDocument();
  });

  it('shows the server error inside the dialog when the change is refused', async () => {
    listUsers.mockResolvedValue(page([alice]));
    setUserActive.mockRejectedValue(Object.assign(new Error('Nope.'), { status: 409, name: 'ApiError' }));
    const user = userEvent.setup();
    renderWithProviders(<UsersPanel />);
    await user.click(await screen.findByRole('button', { name: 'Deactivate Alice A' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Deactivate' }));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toBeInTheDocument();
  });

  it('shows empty and error states', async () => {
    listUsers.mockResolvedValueOnce(page([]));
    const { unmount } = renderWithProviders(<UsersPanel />);
    expect(await screen.findByText('No users yet')).toBeInTheDocument();
    unmount();
    listUsers.mockRejectedValue(Object.assign(new Error('x'), { status: 500 }));
    renderWithProviders(<UsersPanel />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});
