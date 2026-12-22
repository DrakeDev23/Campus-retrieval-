import React, { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useModal } from '../../hooks/useModal';
import { dangerButton, primaryButton, secondaryButton } from './styles';

export default function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  busy = false,
  confirmDisabled = false,
  onConfirm,
  onCancel,
}) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const confirmRef = useRef(null);
  useModal(dialogRef, { open, initialFocus: confirmRef, onEscape: () => !busy && onCancel() });

  if (!open) return null;

  // Rendered into <body>: inside a transformed or stacked parent `fixed` would be relative to that parent.
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <div aria-hidden="true" className="absolute inset-0 bg-slate-900/50" onClick={busy ? undefined : onCancel} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-md max-h-full overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-xl p-6"
      >
        <h2 id={titleId} className="text-lg font-bold text-slate-900">
          {title}
        </h2>
        <div className="mt-2 space-y-3 text-sm text-slate-600 break-words">{children}</div>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button type="button" onClick={onCancel} disabled={busy} className={secondaryButton}>
            {cancelLabel}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            disabled={busy || confirmDisabled}
            className={tone === 'danger' ? dangerButton : primaryButton}
          >
            {busy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
