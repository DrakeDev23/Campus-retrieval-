import React from 'react';
import { ROLE_LABEL } from '../../constants/enums';

export default function MockSignIn({ accounts, signInAs }) {
  return (
    <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm p-6">
      <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
        Mock mode
      </span>
      <h1 className="mt-3 text-xl font-bold text-slate-900">Sign in as a test account</h1>
      <p className="mt-1 text-sm text-slate-600">
        VITE_USE_MOCKS is on and no Clerk key is set. Pick a seeded account. The role shown comes from the mock
        GET /api/v1/auth/me, the same way the real backend assigns it.
      </p>
      <ul className="mt-5 space-y-2">
        {accounts.map((account) => (
          <li key={account.id}>
            <button
              type="button"
              onClick={() => signInAs(account.id)}
              className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/50 text-left"
            >
              <span className="text-sm font-medium text-slate-900">{account.email}</span>
              <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                {ROLE_LABEL[account.role]}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
