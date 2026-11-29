import React from 'react';

export default function EmptyState({ title, message, action }) {
  return (
    <div className="flex flex-col items-center text-center py-16 px-6 border border-dashed border-slate-300 rounded-2xl bg-white">
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      {message && <p className="mt-1.5 max-w-md text-sm text-slate-600">{message}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
