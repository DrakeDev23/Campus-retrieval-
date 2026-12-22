import React, { useState } from 'react';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';
import { IDENTITY_MODE, IdentityContext } from '../../auth/identityContext';
import Sidebar from '../../components/app/Sidebar';
import SettingsPage from './SettingsPage';

const session = vi.hoisted(() => ({ current: null }));
const usersApi = vi.hoisted(() => ({
  updateMe: vi.fn().mockResolvedValue({}),
  deleteMyAccount: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../auth/CurrentUserProvider', () => ({ useCurrentUser: () => session.current }));
vi.mock('../../api/services/usersService', () => usersApi);
vi.mock('../../api/services/notificationsService', () => ({
  listNotifications: () => Promise.resolve({ unread_count: 0, items: [] }),
}));

const studentUser = {
  id: 'u1',
  email: 'alice@campus.edu',
  first_name: 'Alice',
  last_name: 'Student',
  role: 'student',
  student_id: '2026-00123',
  is_active: true,
  created_at: '2026-01-15T00:00:00Z',
};

const adminUser = {
  id: 'a1',
  email: 'admin@campus.edu',
  first_name: 'Ada',
  last_name: 'Admin',
  role: 'administrator',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
};

beforeEach(() => {
  session.current = { user: studentUser, role: 'student', isStudent: true, isAdmin: false, signOut: vi.fn() };
  usersApi.updateMe.mockClear();
  usersApi.deleteMyAccount.mockClear();
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:preview');
  globalThis.URL.revokeObjectURL = vi.fn();
});

describe('SettingsPage', () => {
  it('renders Profile, Account, and Danger zone for students', () => {
    renderWithProviders(<SettingsPage />);
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Profile' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Account' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Danger zone' })).toBeInTheDocument();
    expect(screen.getByText('2026-00123')).toBeInTheDocument();
    expect(screen.getByText('Email & password')).toBeInTheDocument();
    expect(screen.getByTestId('default-avatar')).toHaveTextContent('AS');
  });

  it('renders Profile and Account without Danger zone for administrators', () => {
    session.current = { user: adminUser, role: 'administrator', isStudent: false, isAdmin: true, signOut: vi.fn() };
    renderWithProviders(<SettingsPage />);
    expect(screen.getByRole('heading', { name: 'Profile' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Account' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Danger zone' })).toBeNull();
    expect(screen.queryByRole('button', { name: /delete my account/i })).toBeNull();
  });

  it('opens the name editor without crashing and saves changes', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SettingsPage />);
    await user.click(screen.getByRole('button', { name: /edit name/i }));
    const first = screen.getByLabelText(/first name/i);
    await user.clear(first);
    await user.type(first, 'Alicia');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(usersApi.updateMe).toHaveBeenCalledWith({ firstName: 'Alicia' }));
  });

  it('requires confirmation before deleting account', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SettingsPage />);
    await user.click(screen.getByRole('button', { name: 'Delete my account' }));
    expect(usersApi.deleteMyAccount).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'Delete your account?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(usersApi.deleteMyAccount).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Delete my account' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete account' }));
    await waitFor(() => expect(usersApi.deleteMyAccount).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(session.current.signOut).toHaveBeenCalledTimes(1));
  });

  it('updates profile photo consistently across Sidebar and SettingsPage', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [url, setUrl] = useState(null);
      const identity = {
        mode: IDENTITY_MODE.CLERK,
        isLoaded: true,
        isSignedIn: true,
        signOut: vi.fn(),
        profilePhoto: {
          url,
          canChange: true,
          upload: async () => setUrl('https://img.clerk.com/uploaded-avatar'),
          remove: async () => setUrl(null),
        },
      };
      return (
        <IdentityContext.Provider value={identity}>
          <Sidebar />
          <SettingsPage />
        </IdentityContext.Provider>
      );
    }

    renderWithProviders(<Harness />);
    expect(screen.getAllByTestId('default-avatar').length).toBeGreaterThanOrEqual(2);

    await user.click(screen.getByRole('button', { name: 'Add a photo' }));
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'avatar.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Choose a profile photo'), { target: { files: [file] } });
    await user.click(screen.getByRole('button', { name: 'Save photo' }));

    await waitFor(() => {
      const imgs = screen.getAllByRole('img', { name: /Profile photo of Alice/ });
      expect(imgs.length).toBeGreaterThanOrEqual(2);
      for (const img of imgs) {
        expect(img).toHaveAttribute('src', 'https://img.clerk.com/uploaded-avatar');
        expect(img).toHaveClass('object-cover');
      }
    });
  });
});
