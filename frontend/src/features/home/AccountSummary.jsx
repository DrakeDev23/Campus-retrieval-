import React from 'react';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { ROLE_LABEL } from '../../constants/enums';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export default function AccountSummary() {
  const { user } = useCurrentUser();
  return (
    <dl className="grid sm:grid-cols-3 gap-4 bg-white border border-slate-200 rounded-2xl p-5">
      <div>
        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Email</dt>
        <dd className="mt-1 text-sm font-medium text-slate-900 break-all">{user.email}</dd>
      </div>
      <div>
        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Role</dt>
        <dd className="mt-1 text-sm font-medium text-slate-900">{ROLE_LABEL[user.role]}</dd>
      </div>
      <div>
        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Member since</dt>
        <dd className="mt-1 text-sm font-medium text-slate-900">{dateFormat.format(new Date(user.created_at))}</dd>
      </div>
    </dl>
  );
}
