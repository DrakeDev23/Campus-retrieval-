import React from 'react';
import { Spinner } from './PageLoader';

const bar = 'rounded bg-slate-200';

function CardSkeleton() {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className={`h-3 w-20 ${bar}`} />
      <div className={`mt-4 h-4 w-3/4 ${bar}`} />
      <div className={`mt-3 h-3 w-full ${bar}`} />
      <div className={`mt-2 h-3 w-2/3 ${bar}`} />
      <div className={`mt-6 h-3 w-1/2 ${bar}`} />
    </div>
  );
}

function RowSkeleton() {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex-1">
        <div className={`h-4 w-1/2 ${bar}`} />
        <div className={`mt-3 h-3 w-3/4 ${bar}`} />
      </div>
      <div className={`h-9 w-20 ${bar}`} />
    </div>
  );
}

/** `variant` "cards" or "rows" draws placeholders in the shape of the list that is coming, so the page does not jump
 * when it arrives. The default is a spinner, for single records and small areas. */
export default function LoadingState({ label = 'Loading...', variant = 'spinner' }) {
  if (variant === 'spinner') {
    return (
      <div className="flex items-center justify-center gap-3 py-16" role="status" aria-live="polite">
        <Spinner className="w-6 h-6" />
        <span className="text-sm font-medium text-slate-500">{label}</span>
      </div>
    );
  }
  const cards = variant === 'cards';
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className={`animate-pulse motion-reduce:animate-none ${cards ? 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3' : 'space-y-2'}`}>
        {Array.from({ length: cards ? 6 : 4 }, (_, i) => (cards ? <CardSkeleton key={i} /> : <RowSkeleton key={i} />))}
      </div>
    </div>
  );
}
