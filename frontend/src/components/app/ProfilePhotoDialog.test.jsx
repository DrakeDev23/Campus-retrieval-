import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';
import { IDENTITY_MODE, IdentityContext } from '../../auth/identityContext';
import Avatar from '../ui/Avatar';
import ProfilePhotoDialog from './ProfilePhotoDialog';

const photo = { url: null, canChange: true, upload: vi.fn(), remove: vi.fn() };
const withPhoto = (ui, overrides = {}) => (
  <IdentityContext.Provider value={{ mode: IDENTITY_MODE.CLERK, isLoaded: true, isSignedIn: true, signOut: vi.fn(), profilePhoto: { ...photo, ...overrides } }}>
    {ui}
  </IdentityContext.Provider>
);
const pick = (input, file) => fireEvent.change(input, { target: { files: [file] } });
const png = () => new File([new Uint8Array([137, 80, 78, 71])], 'me.png', { type: 'image/png' });

beforeEach(() => {
  photo.upload = vi.fn().mockResolvedValue(undefined);
  photo.remove = vi.fn().mockResolvedValue(undefined);
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:preview');
  globalThis.URL.revokeObjectURL = vi.fn();
});

describe('Avatar', () => {
  it('shows user initials when there is no photo', () => {
    renderWithProviders(<Avatar url={null} name="Del Noval" />);
    const fallback = screen.getByTestId('default-avatar');
    expect(fallback).toHaveAccessibleName('Del Noval has no profile photo');
    expect(fallback).toHaveTextContent('DN');
    expect(screen.queryByRole('img', { name: /Profile photo of/ })).toBeNull();
  });

  it('shows the photo with object-cover, and falls back to initials if it cannot load', () => {
    renderWithProviders(<Avatar url="https://img.clerk.com/abc" name="Del Noval" />);
    const img = screen.getByRole('img', { name: 'Profile photo of Del Noval' });
    expect(img).toHaveAttribute('src', 'https://img.clerk.com/abc');
    expect(img).toHaveClass('block', 'h-full', 'w-full', 'object-cover');
    expect(img.parentElement).toHaveClass('flex', 'w-10', 'h-10', 'shrink-0', 'rounded-full', 'overflow-hidden');
    fireEvent.error(img);
    expect(screen.getByTestId('default-avatar')).toHaveTextContent('DN');
  });
});

describe('ProfilePhotoDialog', () => {
  it('uploads a chosen photo after a preview', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(withPhoto(<ProfilePhotoDialog open onClose={onClose} name="Del" />));
    expect(screen.getByTestId('default-avatar')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove photo' })).toBeNull(); // nothing to remove yet

    const file = png();
    pick(screen.getByLabelText('Choose a profile photo'), file);
    expect(screen.getByRole('img', { name: 'Profile photo of Del' })).toHaveAttribute('src', 'blob:preview');
    await user.click(screen.getByRole('button', { name: 'Save photo' }));
    await waitFor(() => expect(photo.upload).toHaveBeenCalledWith(file));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('refuses files that are not JPEG, PNG or WebP, or are too big', () => {
    renderWithProviders(withPhoto(<ProfilePhotoDialog open onClose={vi.fn()} name="Del" />));
    const input = screen.getByLabelText('Choose a profile photo');
    pick(input, new File(['x'], 'doc.pdf', { type: 'application/pdf' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a JPEG, PNG, or WebP image.');
    pick(input, new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' }));
    expect(screen.getByRole('alert')).toHaveTextContent('5 MB or smaller');
    expect(screen.queryByRole('button', { name: 'Save photo' })).toBeNull();
    expect(photo.upload).not.toHaveBeenCalled();
  });

  it('removes an existing photo', async () => {
    const user = userEvent.setup();
    renderWithProviders(withPhoto(<ProfilePhotoDialog open onClose={vi.fn()} name="Del" />, { url: 'https://img.clerk.com/abc' }));
    expect(screen.getByRole('img', { name: 'Profile photo of Del' })).toHaveAttribute('src', 'https://img.clerk.com/abc');
    await user.click(screen.getByRole('button', { name: 'Remove photo' }));
    await waitFor(() => expect(photo.remove).toHaveBeenCalled());
  });

  it('explains a failed upload and stays open', async () => {
    photo.upload = vi.fn().mockRejectedValue(new Error('network'));
    const onClose = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(withPhoto(<ProfilePhotoDialog open onClose={onClose} name="Del" />));
    pick(screen.getByLabelText('Choose a profile photo'), png());
    await user.click(screen.getByRole('button', { name: 'Save photo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved');
    expect(onClose).not.toHaveBeenCalled();
  });
});
