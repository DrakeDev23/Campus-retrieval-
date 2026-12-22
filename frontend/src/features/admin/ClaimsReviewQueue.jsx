import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listItems } from '../../api/services/itemsService';
import { queryKeys } from '../../api/queryKeys';
import { categoryLabel } from '../../constants/catalog';
import { adminItemClaimsPath } from '../../routes/paths';
import EmptyState from '../../components/feedback/EmptyState';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import { primaryButton } from '../../components/ui/styles';
import Pagination from '../items/Pagination';
import { formatTimestamp } from '../items/format';

const PAGE_SIZE = 20;

export default function ClaimsReviewQueue() {
  const [page, setPage] = useState(1);
  const params = { hasPendingClaims: true, sort: 'updated_at', page, pageSize: PAGE_SIZE };
  const query = useQuery({
    queryKey: queryKeys.items.list(params),
    queryFn: ({ signal }) => listItems(params, { signal }),
    placeholderData: keepPreviousData,
  });

  if (query.isPending) return <LoadingState label="Loading items with pending claims..." variant="rows" />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  if (query.data.items.length === 0) {
    return <EmptyState title="No claims waiting" message="Items with pending claims appear here. Competing claims are reviewed side by side." />;
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        {query.data.total} item{query.data.total === 1 ? '' : 's'} with pending claims, least recently updated first.
      </p>
      <ul className="space-y-3">
        {query.data.items.map((item) => (
          <li key={item.id} className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-base font-bold text-slate-900">{item.title}</p>
              <p className="mt-1 text-sm text-slate-600">
                {categoryLabel(item.category)} · {item.location_found_or_lost || 'Location not recorded'}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">Updated {formatTimestamp(item.updated_at)}</p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <span className="rounded-full bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-900 text-center whitespace-nowrap">
                {item.pending_claim_count} pending
              </span>
              <Link to={adminItemClaimsPath(item.id)} className={primaryButton}>
                Review claims
              </Link>
            </div>
          </li>
        ))}
      </ul>
      <Pagination page={page} totalPages={Math.max(1, Math.ceil(query.data.total / PAGE_SIZE))} onPageChange={setPage} disabled={query.isPlaceholderData} />
    </div>
  );
}
