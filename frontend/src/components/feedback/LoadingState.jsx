import React from 'react';
import { Spinner } from './PageLoader';

export default function LoadingState({ label = 'Loading...' }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16" role="status" aria-live="polite">
      <Spinner className="w-6 h-6" />
      <span className="text-sm font-medium text-slate-500">{label}</span>
    </div>
  );
}
