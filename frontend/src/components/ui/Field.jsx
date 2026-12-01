import React from 'react';
import { labelClass } from './styles';

export default function Field({ id, label, error, hint, children, required }) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
        {required && <span className="text-rose-600" aria-hidden="true"> *</span>}
      </label>
      {children}
      {(error || hint) && (
        <p id={`${id}-hint`} className={`mt-1 text-xs ${error ? 'text-rose-700' : 'text-slate-500'}`}>
          {error || hint}
        </p>
      )}
    </div>
  );
}
