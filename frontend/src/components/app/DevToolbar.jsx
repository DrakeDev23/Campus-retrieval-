import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { resetMockDb } from '../../api/mock/db';
import { getClerkDevRole, setClerkDevRole } from '../../api/mock/identity';
import { expireAllPresignedUrls } from '../../api/mock/s3';
import { IDENTITY_MODE, useIdentity } from '../../auth/identityContext';
import { ROLE, ROLE_LABEL } from '../../constants/enums';

export default function DevToolbar() {
  const identity = useIdentity();
  const queryClient = useQueryClient();
  const [clerkRole, setClerkRole] = useState(getClerkDevRole);

  const changeRole = (role) => {
    setClerkDevRole(role);
    setClerkRole(role);
    queryClient.clear();
  };

  const [expiredNote, setExpiredNote] = useState('');

  const expirePhotos = () => {
    const count = expireAllPresignedUrls();
    setExpiredNote(`${count} photo URL${count === 1 ? '' : 's'} expired`);
  };

  const reset = () => {
    resetMockDb();
    queryClient.clear();
  };

  return (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 text-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-bold uppercase tracking-wider">Mock API</span>
        <span>Requests are served in the browser. Nothing reaches a backend.</span>
        {identity.mode === IDENTITY_MODE.CLERK && (
          <label className="flex items-center gap-1.5">
            Mock role for Clerk session:
            <select
              value={clerkRole}
              onChange={(e) => changeRole(e.target.value)}
              className="bg-white border border-amber-300 rounded px-1 py-0.5"
            >
              {Object.values(ROLE).map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABEL[role]}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className="ml-auto flex items-center gap-3">
          {expiredNote && <span aria-live="polite">{expiredNote}</span>}
          <button type="button" onClick={expirePhotos} className="underline font-semibold">
            Expire photo URLs
          </button>
        </span>
        <button type="button" onClick={reset} className="underline font-semibold">
          Reset mock data
        </button>
      </div>
    </div>
  );
}
