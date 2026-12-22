import React from 'react';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { displayName } from './displayName';

export default function WelcomeBanner() {
  const { user } = useCurrentUser();

  return (
    <div className="bg-white rounded-2xl border-2 border-slate-200 shadow-sm p-6">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight break-words">
          Welcome back, {displayName(user)}!
        </h1>
        <p className="mt-2 text-sm text-slate-600 max-w-xl leading-relaxed">
          Search items turned in on campus, report something you lost or found, and follow your claims.
        </p>
      </div>
    </div>
  );
}
