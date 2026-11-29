import React from 'react';
import AccountSummary from './AccountSummary';

export default function StudentHomePage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Welcome back</h1>
        <p className="mt-1 text-sm text-slate-600">Search found items, report something you lost or found, and track your claims.</p>
      </header>
      <AccountSummary />
    </div>
  );
}
