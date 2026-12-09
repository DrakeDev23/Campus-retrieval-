import React from 'react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { renderWithProviders } from '../../test/render.jsx';

vi.mock('../../auth/CurrentUserProvider', () => ({ useCurrentUser: () => ({ user: { id: 'admin-1' } }) }));
const listAdministrators = vi.fn();
const addAdministrator = vi.fn();
const changeAdministrator = vi.fn();
const revokeAdministratorInvitation = vi.fn();
vi.mock('../../api/services/adminService', () => ({
  listAdministrators: (...a) => listAdministrators(...a),
  addAdministrator: (...a) => addAdministrator(...a),
  changeAdministrator: (...a) => changeAdministrator(...a),
  revokeAdministratorInvitation: (...a) => revokeAdministratorInvitation(...a),
}));

const { default: AdministratorsPage } = await import('./AdministratorsPage.jsx');

const me = { id: 'admin-1', email: 'desk@campus.edu', first_name: 'Desk', last_name: 'Admin', is_active: true, created_at: '2026-01-01T00:00:00Z' };
const second = { id: 'admin-2', email: 'second@campus.edu', first_name: 'Second', last_name: 'Admin', is_active: false, created_at: '2026-02-01T00:00:00Z' };
const invitation = { id: 'inv-1', email: 'sam@campus.edu', first_name: 'Sam', last_name: 'Successor', created_at: '2026-03-01T00:00:00Z', expires_at: '2026-03-15T00:00:00Z' };
const conflict = (message) => new ApiError({ status: 409, code: 'CONFLICT', message });

beforeEach(() => {
  [listAdministrators, addAdministrator, changeAdministrator, revokeAdministratorInvitation].forEach((m) => m.mockReset());
  listAdministrators.mockResolvedValue({ administrators: [me, second], invitations: [invitation] });
});

describe('AdministratorsPage', () => {
  it('shows a loading state, then the administrators with status and the pending invitations', async () => {
    renderWithProviders(<AdministratorsPage />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Administrators' });
    expect(within(table).getByText('Desk Admin')).toBeInTheDocument();
    expect(within(table).getByText('(you)')).toBeInTheDocument();
    expect(within(table).getByText('Active')).toBeInTheDocument();
    expect(within(table).getByText('Deactivated')).toBeInTheDocument();
    expect(within(table).getByRole('button', { name: 'Reactivate Second Admin' })).toBeInTheDocument();
    expect(within(table).getByRole('button', { name: 'Deactivate Desk Admin' })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Pending invitations' })).getByText(/sam@campus.edu/)).toBeInTheDocument();
  });

  it('never asks for a student ID', async () => {
    renderWithProviders(<AdministratorsPage />);
    await screen.findByRole('table', { name: 'Administrators' });
    expect(screen.queryByLabelText(/student id/i)).toBeNull();
    expect(screen.queryByRole('textbox', { name: /student/i })).toBeNull();
  });

  it('adds an administrator from name and email and reports the invitation', async () => {
    addAdministrator.mockResolvedValue({ outcome: 'invited', email_sent: true, invitation });
    const user = userEvent.setup();
    renderWithProviders(<AdministratorsPage />);
    await screen.findByRole('table', { name: 'Administrators' });
    await user.type(screen.getByLabelText('First name'), 'Sam');
    await user.type(screen.getByLabelText('Last name'), 'Successor');
    await user.type(screen.getByLabelText('Email address'), 'sam@campus.edu');
    await user.click(screen.getByRole('button', { name: 'Add administrator' }));
    expect(addAdministrator).toHaveBeenCalledWith({ firstName: 'Sam', lastName: 'Successor', email: 'sam@campus.edu' });
    expect(await screen.findByText(/An invitation was sent to sam@campus.edu/)).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toHaveValue('');
  });

  it('says so when an existing account was promoted', async () => {
    addAdministrator.mockResolvedValue({ outcome: 'promoted', email_sent: false, administrator: { ...me, email: 'alice@campus.edu' } });
    const user = userEvent.setup();
    renderWithProviders(<AdministratorsPage />);
    await screen.findByRole('table', { name: 'Administrators' });
    await user.type(screen.getByLabelText('First name'), 'Alice');
    await user.type(screen.getByLabelText('Last name'), 'A');
    await user.type(screen.getByLabelText('Email address'), 'alice@campus.edu');
    await user.click(screen.getByRole('button', { name: 'Add administrator' }));
    expect(await screen.findByText(/alice@campus.edu already had an account and is now an administrator/)).toBeInTheDocument();
  });

  it('validates the form before calling the API', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdministratorsPage />);
    await screen.findByRole('table', { name: 'Administrators' });
    await user.type(screen.getByLabelText('Email address'), 'nope');
    await user.click(screen.getByRole('button', { name: 'Add administrator' }));
    expect(addAdministrator).not.toHaveBeenCalled();
    expect(screen.getByText('Enter a first name.')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
  });

  it('shows the server message when adding fails', async () => {
    addAdministrator.mockRejectedValue(conflict('This person is already an administrator.'));
    const user = userEvent.setup();
    renderWithProviders(<AdministratorsPage />);
    await screen.findByRole('table', { name: 'Administrators' });
    await user.type(screen.getByLabelText('First name'), 'Desk');
    await user.type(screen.getByLabelText('Last name'), 'Admin');
    await user.type(screen.getByLabelText('Email address'), 'desk@campus.edu');
    await user.click(screen.getByRole('button', { name: 'Add administrator' }));
    expect(await screen.findByText('This person is already an administrator.')).toBeInTheDocument();
  });

  it('asks for confirmation, then deactivates', async () => {
    changeAdministrator.mockResolvedValue({ ...me, is_active: false });
    const user = userEvent.setup();
    renderWithProviders(<AdministratorsPage />);
    await user.click(await screen.findByRole('button', { name: 'Deactivate Desk Admin' }));
    expect(changeAdministrator).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Deactivate' }));
    expect(changeAdministrator).toHaveBeenCalledWith('admin-1', 'deactivate');
    expect(await screen.findByText('Desk Admin was deactivated.')).toBeInTheDocument();
  });

  it('reactivates and demotes through the same confirmation', async () => {
    changeAdministrator.mockResolvedValue({ ...second, is_active: true });
    const user = userEvent.setup();
    renderWithProviders(<AdministratorsPage />);
    await user.click(await screen.findByRole('button', { name: 'Reactivate Second Admin' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reactivate' }));
    expect(changeAdministrator).toHaveBeenLastCalledWith('admin-2', 'reactivate');
    await user.click(await screen.findByRole('button', { name: 'Demote Second Admin' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Demote to student' }));
    expect(changeAdministrator).toHaveBeenLastCalledWith('admin-2', 'demote');
  });

  it('shows the last-administrator message from the server inside the dialog', async () => {
    const message = 'This would leave the system without an active administrator. Add or reactivate another administrator first.';
    changeAdministrator.mockRejectedValue(conflict(message));
    const user = userEvent.setup();
    renderWithProviders(<AdministratorsPage />);
    await user.click(await screen.findByRole('button', { name: 'Demote Desk Admin' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Demote to student' }));
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByText(/is now a student/)).toBeNull();
  });

  it('revokes a pending invitation after confirmation', async () => {
    revokeAdministratorInvitation.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderWithProviders(<AdministratorsPage />);
    await user.click(await screen.findByRole('button', { name: 'Revoke invitation for sam@campus.edu' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Revoke' }));
    expect(revokeAdministratorInvitation).toHaveBeenCalledWith('inv-1');
    expect(await screen.findByText('The invitation for sam@campus.edu was revoked.')).toBeInTheDocument();
  });

  it('shows an error state with a retry', async () => {
    listAdministrators.mockReset();
    listAdministrators.mockRejectedValue(Object.assign(new Error('x'), { status: 500 }));
    renderWithProviders(<AdministratorsPage />);
    expect(await screen.findByRole('button', { name: /try again|retry/i })).toBeInTheDocument();
  });
});
