import React from 'react';
import AccountSummary from '../home/AccountSummary';

export default function AdminHomePage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Admin portal</h1>
        <p className="mt-1 text-sm text-slate-600">Review reports, manage catalog items, and verify claims.</p>
      </header>
      <AccountSummary />
    </div>
  );
}
