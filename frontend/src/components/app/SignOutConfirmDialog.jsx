import React, { useState } from 'react';
import ConfirmDialog from '../ui/ConfirmDialog';

/** Confirmation modal shown before signing the user out. */
export default function SignOutConfirmDialog({ open, onConfirm, onCancel }) {
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onCancel();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      open={open}
      title="Sign out?"
      confirmLabel="Sign out"
      cancelLabel="Cancel"
      tone="danger"
      busy={busy}
      onConfirm={handleConfirm}
      onCancel={onCancel}
    >
      <p>Are you sure you want to sign out of your account?</p>
    </ConfirmDialog>
  );
}
