import React from 'react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';
import { IDENTITY_MODE, IdentityContext } from '../../auth/identityContext';

vi.mock('@clerk/clerk-react/errors', () => ({ isClerkAPIResponseError: (e) => Boolean(e?.clerkError) }));

const { default: ChangePasswordSection } = await import('./ChangePasswordSection.jsx');

const security = { canChangePassword: true, changePassword: vi.fn() };
const renderSection = (overrides = {}) =>
  renderWithProviders(
    <IdentityContext.Provider value={{ mode: IDENTITY_MODE.CLERK, isLoaded: true, isSignedIn: true, signOut: vi.fn(), accountSecurity: { ...security, ...overrides } }}>
      <ChangePasswordSection />
    </IdentityContext.Provider>,
  );
const clerkError = (code, paramName) => ({ clerkError: true, errors: [{ code, message: code, meta: paramName ? { paramName } : {} }] });

const CURRENT = 'old-password-1234567';
const NEXT = 'a-brand-new-password-2026';

async function fill(user, { current = CURRENT, next = NEXT, confirm = NEXT } = {}) {
  if (current) await user.type(screen.getByLabelText('Current password'), current);
  if (next) await user.type(screen.getByLabelText('New password'), next);
  if (confirm) await user.type(screen.getByLabelText('Confirm new password'), confirm);
}

beforeEach(() => {
  security.changePassword = vi.fn().mockResolvedValue(undefined);
});

describe('ChangePasswordSection', () => {
  it('changes the password and signs out other devices by default', async () => {
    const user = userEvent.setup();
    renderSection();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    await waitFor(() =>
      expect(security.changePassword).toHaveBeenCalledWith({ currentPassword: CURRENT, newPassword: NEXT, signOutOfOtherSessions: true }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Password changed. Other devices have been signed out.');
    expect(screen.getByLabelText('Current password')).toHaveValue(''); // fields are cleared
  });

  it('can keep other devices signed in', async () => {
    const user = userEvent.setup();
    renderSection();
    await fill(user);
    await user.click(screen.getByRole('checkbox', { name: 'Sign out of all other devices' }));
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    await waitFor(() => expect(security.changePassword).toHaveBeenCalledWith(expect.objectContaining({ signOutOfOtherSessions: false })));
    expect(await screen.findByRole('status')).toHaveTextContent(/^Password changed\.$/);
  });

  it.each([
    ['all empty', { current: '', next: '', confirm: '' }, /Enter your current password/],
    ['too short', { next: 'short', confirm: 'short' }, /at least 15 characters/],
    ['not matching', { confirm: 'something-else-entirely' }, /Passwords do not match/],
    ['same as current', { next: CURRENT, confirm: CURRENT }, /different from your current one/],
  ])('checks the form before calling Clerk: %s', async (_name, input, message) => {
    const user = userEvent.setup();
    renderSection();
    await fill(user, input);
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(screen.getAllByRole('alert').map((a) => a.textContent).join(' ')).toMatch(message);
    expect(security.changePassword).not.toHaveBeenCalled();
  });

  it('shows Clerk errors next to the right field', async () => {
    security.changePassword = vi.fn().mockRejectedValue(clerkError('form_password_incorrect', 'current_password'));
    const user = userEvent.setup();
    renderSection();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('Your current password is not correct.')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('explains a breached new password', async () => {
    security.changePassword = vi.fn().mockRejectedValue(clerkError('form_password_pwned', 'new_password'));
    const user = userEvent.setup();
    renderSection();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText(/appeared in a data breach/)).toBeInTheDocument();
  });

  it('asks to sign in again when Clerk requires it, and handles network failures', async () => {
    security.changePassword = vi.fn().mockRejectedValue(clerkError('session_reverification_required'));
    const user = userEvent.setup();
    const { unmount } = renderSection();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/sign out and sign in again/);
    unmount();

    security.changePassword = vi.fn().mockRejectedValue(new Error('offline'));
    renderSection();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Check your connection/);
  });

  it('explains when the account has no password to change', () => {
    renderSection({ canChangePassword: false });
    expect(screen.getByText(/not available for this account/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Current password')).toBeNull();
  });

  it('each eye button shows and hides only its own field', async () => {
    const user = userEvent.setup();
    renderSection();
    const type = (label) => screen.getByLabelText(label).getAttribute('type');
    expect([type('Current password'), type('New password'), type('Confirm new password')]).toEqual(['password', 'password', 'password']);

    await user.click(screen.getByRole('button', { name: 'Show new password' }));
    expect([type('Current password'), type('New password'), type('Confirm new password')]).toEqual(['password', 'text', 'password']);

    await user.click(screen.getByRole('button', { name: 'Show current password' }));
    expect([type('Current password'), type('New password'), type('Confirm new password')]).toEqual(['text', 'text', 'password']);

    await user.click(screen.getByRole('button', { name: 'Hide new password' }));
    expect([type('Current password'), type('New password'), type('Confirm new password')]).toEqual(['text', 'password', 'password']);
    expect(screen.getByRole('button', { name: 'Show password confirmation' })).toHaveAttribute('aria-pressed', 'false');
  });
});
