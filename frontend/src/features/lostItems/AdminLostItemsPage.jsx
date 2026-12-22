import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listLostItems } from '../../api/services/lostItemsService';
import { queryKeys } from '../../api/queryKeys';
import { LOST_ITEM_STATUS, PAGINATION } from '../../constants/enums';
import { categoryLabel } from '../../constants/catalog';
import { ROUTES, adminLostItemPath } from '../../routes/paths';
import EmptyState from '../../components/feedback/EmptyState';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import { secondaryButton } from '../../components/ui/styles';
import { personName } from '../home/displayName';
import Pagination from '../items/Pagination';
import { formatCalendarDate, formatTimestamp } from '../items/format';
import LostItemFilters from './LostItemFilters';
import LostItemStatusBadge from './LostItemStatusBadge';

const PAGE_SIZE = 15;
const STATUSES = Object.values(LOST_ITEM_STATUS);

/** Admin: every lost-item report. Found items are managed on their own page. */
export default function AdminLostItemsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = {
    keyword: searchParams.get('keyword') || '',
    category: searchParams.get('category') || '',
    status: searchParams.get('status') || '',
  };
  const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
  const params = { ...filters, page, pageSize: PAGE_SIZE };
  const query = useQuery({
    queryKey: queryKeys.lostItems.list(params),
    queryFn: ({ signal }) => listLostItems(params, { signal }),
    placeholderData: keepPreviousData,
  });

  const navigate = (next) => {
    const merged = { ...filters, page: 1, ...next };
    const out = new URLSearchParams();
    Object.entries(merged).forEach(([k, v]) => {
      if (v && !(k === 'page' && v === 1)) out.set(k, String(v));
    });
    setSearchParams(out);
  };
  const filtered = Boolean(filters.keyword || filters.category || filters.status);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Lost items</h1>
        <p className="mt-1 text-sm text-slate-600">
          Reports from students who lost something. To match one with something handed in, open the report and pick the found item. Found items and claims are managed under{' '}
          <Link to={ROUTES.items} className="font-semibold text-blue-700 underline">
            Found items
          </Link>
          .
        </p>
      </header>

      <LostItemFilters
        filters={filters}
        statuses={STATUSES}
        onChange={(patch) => navigate(patch)}
        onClear={() => navigate({ keyword: '', category: '', status: '' })}
      />

      {query.isPending ? (
        <LoadingState label="Loading lost items..." variant="rows" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : query.data.items.length === 0 ? (
        <EmptyState
          title={filtered ? 'No reports match your filters' : 'No lost-item reports yet'}
          message={filtered ? 'Try a different keyword, category or status. You can search by reporter name or email too.' : 'Reports from students appear here.'}
        />
      ) : (
        <section aria-label="Lost item reports" aria-busy={query.isPlaceholderData} className="space-y-4">
          <p className="text-sm text-slate-600" aria-live="polite">
            {query.data.total} report{query.data.total === 1 ? '' : 's'}
          </p>
          <ul className={`space-y-2 transition-opacity ${query.isPlaceholderData ? 'opacity-60' : ''}`}>
            {query.data.items.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={adminLostItemPath(r.id)} className="font-semibold text-slate-900 hover:text-blue-700">
                      {r.title}
                    </Link>
                    <LostItemStatusBadge status={r.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500 break-words">
                    {categoryLabel(r.category)} · {r.last_known_location} · lost {formatCalendarDate(r.date_lost)} · reported {formatTimestamp(r.created_at)}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 break-all">
                    {personName(r.reporter)}
                    {r.reporter?.email && ` · ${r.reporter.email}`}
                  </p>
                </div>
                <Link to={adminLostItemPath(r.id)} className={secondaryButton} aria-label={`Open report ${r.title}`}>
                  Open
                </Link>
              </li>
            ))}
          </ul>
          <Pagination
            page={page}
            totalPages={Math.max(1, Math.ceil(query.data.total / (query.data.page_size || PAGINATION.DEFAULT_PAGE_SIZE)))}
            onPageChange={(p) => navigate({ page: p })}
            disabled={query.isPlaceholderData}
          />
        </section>
      )}
    </div>
  );
}
