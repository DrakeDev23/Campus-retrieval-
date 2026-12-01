import React, { useEffect, useId, useRef, useState } from 'react';
import { PHOTO_ACCEPT, photoProblem } from './photoFile';
import { labelClass, secondaryButton } from './styles';

export default function PhotoPicker({ label = 'Photo (optional)', file, onChange, disabled, error: serverError }) {
  const id = useId();
  const inputRef = useRef(null);
  const [problem, setProblem] = useState(null);
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      if (inputRef.current) inputRef.current.value = '';
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pick = (event) => {
    const chosen = event.target.files?.[0] || null;
    const issue = photoProblem(chosen);
    setProblem(issue);
    if (issue) event.target.value = '';
    onChange(issue ? null : chosen);
  };

  const message = problem || serverError;

  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept={PHOTO_ACCEPT}
        onChange={pick}
        disabled={disabled}
        aria-invalid={Boolean(message)}
        aria-describedby={`${id}-hint`}
        className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-slate-700 hover:file:bg-slate-200"
      />
      <p id={`${id}-hint`} className={`mt-1 text-xs ${message ? 'text-rose-700' : 'text-slate-500'}`}>
        {message || 'JPEG, PNG or WebP, up to 5 MB.'}
      </p>
      {preview && (
        <div className="mt-3 flex items-end gap-3">
          <img src={preview} alt="Selected photo preview" className="h-28 w-36 rounded-lg border border-slate-200 object-cover" />
          <button type="button" onClick={() => onChange(null)} disabled={disabled} className={secondaryButton}>
            Remove
          </button>
        </div>
      )}
    </div>
  );
}
