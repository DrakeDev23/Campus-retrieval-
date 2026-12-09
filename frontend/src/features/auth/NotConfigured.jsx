import React from 'react';

export default function NotConfigured() {
  return (
    <div className="w-full max-w-md bg-white border border-rose-200 rounded-2xl p-6">
      <h1 className="text-xl font-bold text-slate-900">Sign-in is not configured</h1>
      <p className="mt-2 text-sm text-slate-600">
        This build has no Clerk publishable key. Set <code className="font-mono text-xs">VITE_CLERK_PUBLISHABLE_KEY</code> and rebuild the
        frontend.
      </p>
    </div>
  );
}
