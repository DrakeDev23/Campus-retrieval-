import React from 'react';
import { NETWORK_ERROR_STATUS, isApiError } from '../../api';

const COPY = {
  [NETWORK_ERROR_STATUS]: { title: 'Connection problem', message: 'Could not reach the server. Check your connection and try again.' },
  400: { title: 'Invalid request', message: 'The request had invalid parameters. Adjust it and try again.' },
  401: { title: 'Your session has expired', message: 'Sign in again to continue.' },
  403: { title: "You don't have access", message: "Your account doesn't have permission to view this." },
  404: { title: 'Not found', message: "This record doesn't exist or isn't available to you." },
  409: { title: 'Conflict', message: 'This action conflicts with the current state of the record.' },
  413: { title: 'File too large', message: 'Photos must be 5 MB or smaller.' },
  415: { title: 'Unsupported file type', message: 'Upload a JPEG, PNG, or WebP image.' },
  422: { title: 'Check your input', message: 'Some fields are missing or invalid.' },
  429: { title: 'Too many requests', message: 'Wait a moment, then try again.' },
  503: { title: 'Temporarily unavailable', message: 'Part of the service is not available right now. Try again later.' },
};

const SERVER_ERROR = { title: 'Something went wrong', message: 'The server could not complete the request. Try again later.' };

const NO_RETRY = new Set([400, 401, 403, 404]);
// 503 is included because the backend explains it (for example, photo storage not set up) in words the user can act on.
const SHOW_SERVER_MESSAGE = new Set([409, 413, 415, 422, 503]);

export function describeError(error) {
  const status = isApiError(error) ? error.status : null;
  const base = COPY[status] || SERVER_ERROR;
  // ApiError falls back to "Request failed with status N" when the server sent no message; that is not for users.
  const serverMessage = error?.message && !/^Request failed with status \d+$/.test(error.message) ? error.message : null;
  const message = SHOW_SERVER_MESSAGE.has(status) && serverMessage ? serverMessage : base.message;
  return { status, title: base.title, message };
}

export default function ErrorState({ error, onRetry, title, message, action }) {
  const described = describeError(error);
  const canRetry = onRetry && !NO_RETRY.has(described.status);

  return (
    <div role="alert" className="flex flex-col items-center text-center py-16 px-6 border border-rose-200 rounded-2xl bg-rose-50/40">
      {described.status !== null && described.status !== NETWORK_ERROR_STATUS && (
        <span className="text-xs font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded">{described.status}</span>
      )}
      <h3 className="mt-3 text-base font-semibold text-slate-900">{title || described.title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-slate-600">{message || described.message}</p>
      <div className="mt-5 flex gap-3">
        {canRetry && (
          <button
            type="button"
            onClick={() => onRetry()}
            className="touch-target px-4 py-2 rounded-lg bg-white border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Try again
          </button>
        )}
        {action}
      </div>
    </div>
  );
}
