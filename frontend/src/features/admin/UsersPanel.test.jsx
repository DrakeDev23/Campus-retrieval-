import React from 'react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

vi.mock('../../auth/CurrentUserProvider', () => ({ useCurrentUser: () => ({ user: { id: 'admin-1' } }) }));
const listUsers = vi.fn();
const setUserActive = vi.fn();
const setStudentId = vi.fn();
const setStudentIdVerified = vi.fn();
vi.mock('../../api/services/usersService', () => ({
  listUsers: (...a) => listUsers(...a),
  setUserActive: (...a) => setUserActive(...a),
  setStudentId: (...a) => setStudentId(...a),
  setStudentIdVerified: (...a) => setStudentIdVerified(...a),
}));

const { default: UsersPanel } = await import('./UsersPanel.jsx');

const page = (items) => ({ items, page: 1, page_size: 20, total: items.length });
const alice = {
  id: 'u1',
  email: 'alice@campus.edu',
  first_name: 'Alice',
  last_name: 'A',
  role: 'student',
  student_id: '20240001',
  student_id_verified_at: null,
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
  setStudentId.mockReset().mockResolvedValue({});
  setStudentIdVerified.mockReset().mockResolvedValue({});
});

describe('UsersPanel', () => {
  it('shows a loading state, then the accounts, and no action on the signed-in admin', async () => {
    listUsers.mockResolvedValue(page([alice, me]));
    renderWithProviders(<UsersPanel />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'User accounts' });
    expect(within(table).getByRole('button', { name: 'Deactivate Alice A' })).toBeInTheDocument();
    expect(within(table).getAllByRole('button', { name: /activate/ })).toHaveLength(1);
    expect(within(table).getAllByRole('button', { name: /student ID/ })).toHaveLength(1);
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

  const openIdDialog = async (user) => {
    listUsers.mockResolvedValue(page([alice]));
    renderWithProviders(<UsersPanel />);
    expect(await screen.findByText('ID not verified')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Check or change the student ID of Alice A' }));
    return within(screen.getByRole('dialog'));
  };

  it('verifies a student ID only after staff say they compared the card', async () => {
    const user = userEvent.setup();
    const dialog = await openIdDialog(user);
    expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.click(dialog.getByRole('radio', { name: /compared the physical card/ }));
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    expect(setStudentIdVerified).toHaveBeenCalledWith('u1', true);
    expect(await screen.findByText("Alice A's student ID is verified.")).toBeInTheDocument();
  });

  it('checks a corrected number before sending it', async () => {
    const user = userEvent.setup();
    const dialog = await openIdDialog(user);
    await user.click(dialog.getByRole('radio', { name: 'Correct the number' }));
    await user.type(dialog.getByLabelText('Student ID on the card'), '123');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    expect(dialog.getByRole('alert')).toBeInTheDocument();
    expect(setStudentId).not.toHaveBeenCalled();
    await user.type(dialog.getByLabelText('Student ID on the card'), '4567');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    expect(setStudentId).toHaveBeenCalledWith('u1', '1234567');
  });

  it('frees a number that belongs to someone else, and searches by student ID', async () => {
    const user = userEvent.setup();
    const dialog = await openIdDialog(user);
    await user.click(dialog.getByRole('radio', { name: /Free this number/ }));
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    expect(setStudentId).toHaveBeenCalledWith('u1', null);
    await screen.findByText('Student ID 20240001 is free. Its owner can register now.');
    await user.type(screen.getByLabelText('Find a user'), '20240001{Enter}');
    expect(listUsers).toHaveBeenLastCalledWith(expect.objectContaining({ q: '20240001', page: 1 }), expect.anything());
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
