import React from 'react';
import { Link } from 'react-router-dom';
import { ITEM_STATUS } from '../../constants/enums';
import { categoryLabel } from '../../constants/catalog';
import { adminItemPath, claimItemPath, itemDetailPath } from '../../routes/paths';
import DeleteItemButton from '../admin/DeleteItemButton';
import StatusBadge from '../../components/ui/StatusBadge';
import ItemStatusBadge from './ItemStatusBadge';
import { formatTimestamp } from './format';

/** `isAdmin` adds Manage and Delete under the card (outside the link, so they are separate controls). */
export default function ItemResultCard({ item, returnSearch, isAdmin = false, hasActiveClaim = false }) {
  const canClaim = !isAdmin && item.item_status === ITEM_STATUS.ACTIVE;
  const isSensitive = Boolean(item.is_sensitive);
  return (
    <li className="flex flex-col">
      <Link
        to={itemDetailPath(item.id)}
        state={{ returnSearch }}
        className={`group flex flex-1 flex-col bg-white border border-slate-200 p-5 ${isAdmin || canClaim ? 'rounded-t-2xl border-b-0' : 'rounded-2xl'} hover:border-blue-300 hover:shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-blue-700">{categoryLabel(item.category)}</span>
          <div className="flex items-center gap-1.5">
            {isSensitive && <StatusBadge tone="blue">Privacy shielded</StatusBadge>}
            {item.item_status !== ITEM_STATUS.ACTIVE && <ItemStatusBadge status={item.item_status} />}
          </div>
        </div>
        <h2 className="mt-2 text-base font-semibold text-slate-900 group-hover:text-blue-700">{item.title}</h2>
        {item.description && <p className="mt-1.5 text-sm text-slate-600 line-clamp-2">{item.description}</p>}
        <div className="mt-auto pt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-slate-500">
          <span>{item.location_found_or_lost || 'Location not recorded'}</span>
          {formatTimestamp(item.updated_at) && <span>Updated {formatTimestamp(item.updated_at)}</span>}
        </div>
      </Link>
      {canClaim && (
        <div className="flex items-center justify-end gap-2 rounded-b-2xl border border-slate-200 bg-slate-50 px-5 py-2.5">
          {item.is_own_report ? (
            <span className="touch-target inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">Your Report</span>
          ) : hasActiveClaim ? (
            <button
              type="button"
              disabled
              className="touch-target inline-flex cursor-not-allowed items-center rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white opacity-60"
              aria-label={`Claim submitted: ${item.title}`}
            >
              Claim submitted
            </button>
          ) : (
            <Link
              to={claimItemPath(item.id)}
              className="touch-target inline-flex items-center rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              aria-label={`Claim Item: ${item.title}`}
            >
              Claim Item
            </Link>
          )}
        </div>
      )}
      {isAdmin && (
        <div className="flex items-center justify-end gap-2 rounded-b-2xl border border-slate-200 bg-slate-50 px-5 py-2.5">
          <Link
            to={adminItemPath(item.id)}
            className="touch-target inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            aria-label={`Manage ${item.title}`}
          >
            Manage
          </Link>
          <DeleteItemButton item={item} />
        </div>
      )}
    </li>
  );
}
