import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import ConfirmDialog from './ConfirmDialog.jsx';

describe('ConfirmDialog', () => {
  it('renders nothing when closed', () => {
    render(<ConfirmDialog open={false} title="T" onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('is a labelled modal dialog that focuses the confirm button', () => {
    render(
      <ConfirmDialog open title="Delete it?" confirmLabel="Delete" onConfirm={() => {}} onCancel={() => {}}>
        body
      </ConfirmDialog>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Delete it?' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus();
  });

  it('cancels on Escape but not while busy', async () => {
    const onCancel = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<ConfirmDialog open title="T" onConfirm={() => {}} onCancel={onCancel} />);
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
    rerender(<ConfirmDialog open busy title="T" onConfirm={() => {}} onCancel={onCancel} />);
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Working...' })).toBeDisabled();
  });

  it('calls onConfirm', async () => {
    const onConfirm = vi.fn();
    render(<ConfirmDialog open title="T" confirmLabel="Yes" onConfirm={onConfirm} onCancel={() => {}} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Yes' }));
    expect(onConfirm).toHaveBeenCalled();
  });

  it('keeps Tab inside the dialog and stops the page behind from scrolling', async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <>
        <button type="button">Behind</button>
        <ConfirmDialog open title="T" confirmLabel="Yes" onConfirm={() => {}} onCancel={() => {}} />
      </>,
    );
    expect(document.body.style.overflow).toBe('hidden');
    expect(screen.getByRole('button', { name: 'Yes' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Yes' })).toHaveFocus();
    unmount();
    expect(document.body.style.overflow).toBe('');
  });
});
