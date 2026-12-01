import React from 'react';
import { Link } from 'react-router-dom';
import { REPORT_TYPE } from '../../constants/enums';
import { ROUTES, reportNewPath } from '../../routes/paths';
import { primaryButton, secondaryButton, linkClass } from '../../components/ui/styles';

const ACTIONS = [
  {
    id: 'lost',
    title: 'Report a Lost Item',
    desc: 'Submit details about a missing belonging on campus.',
    to: reportNewPath(REPORT_TYPE.MISSING),
    actionText: 'Report lost item',
    primary: true,
    elevation: true,
  },
  {
    id: 'found',
    title: 'Report a Found Item',
    desc: 'Help reunite misplaced items with their rightful owners.',
    to: reportNewPath(REPORT_TYPE.FOUND),
    actionText: 'Report found item',
    primary: false,
    elevation: false,
  },
  {
    id: 'browse',
    title: 'Browse Campus Items',
    desc: 'Explore officially cataloged found belongings.',
    to: ROUTES.items,
    actionText: 'Browse Catalog',
    primary: false,
    elevation: false,
  },
];

export default function QuickActions() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {ACTIONS.map((act) => (
        <div
          key={act.id}
          className={`bg-white rounded-2xl ${act.elevation ? 'border-2 border-slate-300 shadow-md' : 'border border-slate-200'} p-6 flex flex-col justify-between transition hover:border-slate-400`}
        >
          <div>
            <h3 className={`${act.primary ? 'text-base' : 'text-sm'} font-bold text-slate-900`}>{act.title}</h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">{act.desc}</p>
          </div>
          <div className="mt-5 pt-4 border-t border-slate-200">
            <Link to={act.to} className={act.primary ? primaryButton : `${linkClass} inline-flex items-center`}>
              {act.actionText} {!act.primary && <span aria-hidden="true">&rarr;</span>}
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}
