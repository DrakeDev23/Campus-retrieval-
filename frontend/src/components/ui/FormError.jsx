import React from 'react';
import { formErrorMessage } from './formErrors';

export default function FormError({ error, message }) {
  const text = message || formErrorMessage(error);
  if (!text) return null;
  return (
    <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
      {text}
    </p>
  );
}
