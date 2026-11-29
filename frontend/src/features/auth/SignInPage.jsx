import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { SignIn } from '@clerk/clerk-react';
import { IDENTITY_MODE, useIdentity } from '../../auth/identityContext';
import { ROLE_LABEL } from '../../constants/enums';
import { ROUTES } from '../../routes/paths';
import AuthShell from './AuthShell';

export function safeReturnPath(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : null;
}

function MockSignIn({ accounts, signInAs }) {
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

function NotConfigured() {
  return (
    <div className="w-full max-w-md bg-white border border-rose-200 rounded-2xl p-6">
      <h1 className="text-xl font-bold text-slate-900">Sign-in is not configured</h1>
      <p className="mt-2 text-sm text-slate-600">
        Set <code className="font-mono text-xs">VITE_CLERK_PUBLISHABLE_KEY</code> in <code className="font-mono text-xs">.env</code>, or set{' '}
        <code className="font-mono text-xs">VITE_USE_MOCKS=true</code> to use test accounts against the mock API.
      </p>
    </div>
  );
}

export default function SignInPage() {
  const identity = useIdentity();
  const location = useLocation();
  const returnTo = safeReturnPath(location.state?.from);

  if (identity.isLoaded && identity.isSignedIn) {
    return <Navigate to={ROUTES.appHome} replace state={returnTo ? { from: returnTo } : undefined} />;
  }

  return (
    <AuthShell>
      {identity.mode === IDENTITY_MODE.CLERK && (
        <SignIn
          routing="path"
          path={ROUTES.signIn}
          signUpUrl={ROUTES.signUp}
          fallbackRedirectUrl={returnTo || ROUTES.appHome}
        />
      )}
      {identity.mode === IDENTITY_MODE.MOCK && <MockSignIn {...identity.mock} />}
      {identity.mode === IDENTITY_MODE.UNCONFIGURED && <NotConfigured />}
    </AuthShell>
  );
}
