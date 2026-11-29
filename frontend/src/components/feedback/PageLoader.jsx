import React from 'react';

export function Spinner({ className = 'w-8 h-8' }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block rounded-full border-[3px] border-blue-600 border-t-transparent animate-spin ${className}`}
    />
  );
}

export default function PageLoader({ label = 'Loading...' }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-3">
        <Spinner />
        <p className="text-sm font-medium text-slate-500">{label}</p>
      </div>
    </div>
  );
}
