import React from 'react';

const TONE = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  info: 'border-blue-200 bg-blue-50 text-blue-900',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
};

export default function Notice({ tone = 'info', children, onDismiss }) {
  return (
    <div role="status" className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${TONE[tone]}`}>
      <div className="min-w-0">{children}</div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="shrink-0 text-xs font-semibold underline">
          Dismiss
        </button>
      )}
    </div>
  );
}
