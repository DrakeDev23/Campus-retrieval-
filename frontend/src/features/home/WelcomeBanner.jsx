import React from 'react';
import { Link } from 'react-router-dom';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { REPORT_TYPE } from '../../constants/enums';
import { reportNewPath } from '../../routes/paths';
import { displayName } from './displayName';
import { PackagePlus, PlusCircle } from './icons';
import { primaryButton, secondaryButton } from '../../components/ui/styles';

export default function WelcomeBanner() {
  const { user } = useCurrentUser();

  return (
    <div className="bg-white rounded-2xl border-2 border-slate-200 shadow-sm p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight break-words">
          Welcome back, {displayName(user)}!
        </h1>
        <p className="mt-2 text-sm text-slate-600 max-w-xl leading-relaxed">
          Search items turned in on campus, report something you lost or found, and follow your claims.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
        <Link to={reportNewPath(REPORT_TYPE.MISSING)} className={primaryButton}>
          <PlusCircle className="w-4 h-4" />
          Report Lost
        </Link>
        <Link to={reportNewPath(REPORT_TYPE.FOUND)} className={secondaryButton}>
          <PackagePlus className="w-4 h-4" />
          Report Found
        </Link>
      </div>
    </div>
  );
}
