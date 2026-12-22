import React from 'react';
import { Link } from 'react-router-dom';
import { categoryLabel } from '../../constants/catalog';
import StatusBadge from '../../components/ui/StatusBadge';
import { secondaryButton } from '../../components/ui/styles';
import { personName } from '../home/displayName';
import { formatCalendarDate } from '../items/format';
import LostItemPhoto from './LostItemPhoto';
import LostItemStatusBadge, { LostItemTypeBadge } from './LostItemStatusBadge';

/** A lost-item report. Its only action is View Details: lost reports are never claimed. */
export default function LostItemCard({ report, to, showReporter = false }) {
  return (
    <li className="flex flex-col rounded-2xl border border-slate-200 bg-white overflow-hidden hover:border-blue-300 hover:shadow-sm transition">
      {report.photo && <LostItemPhoto photo={report.photo} alt="" className="h-36 w-full" />}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <LostItemTypeBadge />
            {report.is_mine && <StatusBadge tone="blue">Your report</StatusBadge>}
          </div>
          <LostItemStatusBadge status={report.status} />
        </div>
        <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">{categoryLabel(report.category)}</p>
        <h2 className="mt-1 text-base font-semibold text-slate-900">{report.title}</h2>
        <p className="mt-1.5 text-sm text-slate-600 line-clamp-2">{report.description}</p>
        <dl className="mt-auto pt-4 space-y-0.5 text-xs text-slate-500">
          <div className="flex gap-1">
            <dt className="font-semibold">Last seen:</dt>
            <dd className="min-w-0 break-words">{report.last_known_location}</dd>
          </div>
          <div className="flex gap-1">
            <dt className="font-semibold">Lost on:</dt>
            <dd>{formatCalendarDate(report.date_lost)}</dd>
          </div>
          {showReporter && report.reporter && (
            <div className="flex gap-1">
              <dt className="font-semibold">Reporter:</dt>
              <dd className="min-w-0 break-all">{personName(report.reporter)}</dd>
            </div>
          )}
        </dl>
        <Link to={to} className={`${secondaryButton} mt-4 w-full`} aria-label={`View Details for ${report.title}`}>
          View Details
        </Link>
      </div>
    </li>
  );
}
