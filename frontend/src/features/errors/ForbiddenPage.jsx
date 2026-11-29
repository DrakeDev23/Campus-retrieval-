import React from 'react';
import { Link } from 'react-router-dom';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { ROLE, ROLE_LABEL } from '../../constants/enums';
import { ROUTES } from '../../routes/paths';

export default function ForbiddenPage() {
  const { role } = useCurrentUser();
  const home = role === ROLE.ADMINISTRATOR ? ROUTES.adminHome : ROUTES.studentHome;
  return (
    <section className="flex items-center justify-center px-4 py-24">
      <div className="text-center max-w-md">
        <span className="text-xs font-bold uppercase tracking-wider text-rose-700 bg-rose-50 border border-rose-100 px-2.5 py-1 rounded-md">
          403
        </span>
        <h1 className="mt-4 text-3xl font-extrabold text-slate-900 tracking-tight">Access restricted</h1>
        <p className="mt-3 text-base text-slate-600">
          This page isn't available to your account
          {role ? ` (${ROLE_LABEL[role]})` : ''}.
        </p>
        <Link
          to={home}
          className="mt-6 inline-flex px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm"
        >
          Back to my home
        </Link>
      </div>
    </section>
  );
}
