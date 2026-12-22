import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation } from '@tanstack/react-query';
import { useProfilePhoto } from '../../auth/identityContext';
import { useModal } from '../../hooks/useModal';
import Avatar from '../ui/Avatar';
import FormError from '../ui/FormError';
import { PHOTO_ACCEPT, photoProblem } from '../ui/photoFile';
import { dangerButton, primaryButton, secondaryButton } from '../ui/styles';

/** Upload, replace or remove the signed-in person's own profile photo. Same for students and administrators. */
export default function ProfilePhotoDialog({ open, onClose, name }) {
  const id = useId();
  const photo = useProfilePhoto();
  const inputRef = useRef(null);
  const dialogRef = useRef(null);
  const [file, setFile] = useState(null);
  const [problem, setProblem] = useState(null);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => (preview ? () => URL.revokeObjectURL(preview) : undefined), [preview]);

  const reset = () => {
    setFile(null);
    setProblem(null);
    save.reset();
    remove.reset();
  };
  const close = () => {
    reset();
    onClose();
  };
  const save = useMutation({ mutationFn: () => photo.upload(file), onSuccess: close });
  const remove = useMutation({ mutationFn: () => photo.remove(), onSuccess: close });
  const busy = save.isPending || remove.isPending;

  useModal(dialogRef, { open, onEscape: () => !busy && close() });

  if (!open) return null;
  const error = problem || (save.error || remove.error ? 'The photo could not be saved. Check your connection and try again.' : null);

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <div aria-hidden="true" className="absolute inset-0 bg-slate-900/50" onClick={busy ? undefined : close} />
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} className="relative max-h-full w-full max-w-sm overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <h2 id={`${id}-title`} className="text-lg font-bold text-slate-900">
          Profile photo
        </h2>
        <div className="mt-4 flex justify-center">
          <Avatar url={preview || photo.url} name={name} size="xl" />
        </div>
        <p className="mt-3 text-center text-xs text-slate-500">JPEG, PNG or WebP, up to 5 MB. Shown on your account in this app.</p>
        <input
          ref={inputRef}
          id={`${id}-file`}
          type="file"
          accept={PHOTO_ACCEPT}
          className="sr-only"
          aria-label="Choose a profile photo"
          disabled={busy}
          onChange={(e) => {
            const chosen = e.target.files?.[0] || null;
            const issue = photoProblem(chosen);
            setProblem(issue);
            setFile(issue ? null : chosen);
            e.target.value = '';
          }}
        />
        <div className="mt-4 flex flex-col gap-2">
          <button type="button" className={secondaryButton} onClick={() => inputRef.current?.click()} disabled={busy}>
            {photo.url || file ? 'Choose a different photo' : 'Choose a photo'}
          </button>
          {file && (
            <button type="button" className={primaryButton} onClick={() => save.mutate()} disabled={busy}>
              {save.isPending ? 'Saving...' : 'Save photo'}
            </button>
          )}
          {photo.url && !file && (
            <button type="button" className={dangerButton} onClick={() => remove.mutate()} disabled={busy}>
              {remove.isPending ? 'Removing...' : 'Remove photo'}
            </button>
          )}
        </div>
        {error && (
          <div className="mt-3">
            <FormError message={error} />
          </div>
        )}
        <div className="mt-4 flex justify-end">
          <button type="button" className="touch-target px-2 text-sm font-semibold text-slate-600 hover:text-slate-900" onClick={close} disabled={busy}>
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
