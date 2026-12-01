import React from 'react';
import { Link } from 'react-router-dom';
import { ITEM_STATUS } from '../../constants/enums';
import { ITEM_CATEGORY, categoryLabel } from '../../constants/catalog';
import { itemDetailPath } from '../../routes/paths';
import StatusBadge from '../../components/ui/StatusBadge';
import ItemStatusBadge from './ItemStatusBadge';
import { formatTimestamp } from './format';

export default function ItemResultCard({ item, returnSearch }) {
  const isSensitive = item.category === ITEM_CATEGORY.IDS_WALLETS;
  return (
    <li>
      <Link
        to={itemDetailPath(item.id)}
        state={{ returnSearch }}
        className="group flex h-full flex-col bg-white border border-slate-200 rounded-2xl p-5 hover:border-blue-300 hover:shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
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
    </li>
  );
}
