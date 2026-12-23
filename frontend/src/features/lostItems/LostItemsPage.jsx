import React, { useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listLostItems, listMyLostItems } from '../../api/services/lostItemsService';
import { queryKeys } from '../../api/queryKeys';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { LOST_ITEM_STATUS } from '../../constants/enums';
import { ROUTES, lostItemPath, reportNewPath } from '../../routes/paths';
import EmptyState from '../../components/feedback/EmptyState';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import Notice from '../../components/ui/Notice';
import { linkClass, primaryButton, secondaryButton } from '../../components/ui/styles';
import Pagination from '../items/Pagination';
import LostItemCard from './LostItemCard';
import LostItemFilters from './LostItemFilters';

const PAGE_SIZE = 6;
const TABS = [
  { id: 'all', label: 'Reports from students' },
  { id: 'mine', label: 'My lost reports' },
];
const MY_STATUSES = Object.values(LOST_ITEM_STATUS);

/** Student page: lost-item reports. Found items live on their own page and are the only place to claim an item. */
export default function LostItemsPage() {
  const location = useLocation();
  const { isAdmin, isStudent } = useCurrentUser();
  const [flash, setFlash] = useState(location.state?.flash || null);
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = isStudent && searchParams.get('tab') === 'mine' ? 'mine' : 'all';
  const filters = {
    keyword: searchParams.get('keyword') || '',
    category: searchParams.get('category') || '',
    status: tab === 'mine' ? searchParams.get('status') || '' : '',
  };
  const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
  const params = { ...filters, page, pageSize: PAGE_SIZE };

  const query = useQuery({
    queryKey: tab === 'mine' ? queryKeys.lostItems.mine(params) : queryKeys.lostItems.list(params),
    queryFn: ({ signal }) => (tab === 'mine' ? listMyLostItems(params, { signal }) : listLostItems(params, { signal })),
    placeholderData: keepPreviousData,
    enabled: !isAdmin,
  });

  if (isAdmin) return <Navigate to={ROUTES.adminLostItems} replace />;

  const navigate = (next) => {
    const merged = { tab, ...filters, page: 1, ...next };
    const out = new URLSearchParams();
    Object.entries(merged).forEach(([k, v]) => {
      if (v && !(k === 'tab' && v === 'all') && !(k === 'page' && v === 1)) out.set(k, String(v));
    });
    setSearchParams(out);
  };

  return (
    <div className="space-y-6">
      <Link to={ROUTES.catalog} className={linkClass}>
        <span aria-hidden="true">←</span> Back to catalog
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold text-slate-900">Lost items</h1>
          <p className="mt-1 text-sm text-slate-600">
            Reports from students who lost something on campus. If you have seen one of these items, hand it in using <strong>Report a found item</strong> so staff can match it.
            Looking to claim something that was handed in? Go to{' '}
            <Link to={ROUTES.items} className="font-semibold text-blue-700 underline">
              Found items
            </Link>
            .
          </p>
        </div>
        <Link to={ROUTES.lostItemNew} className={primaryButton}>
          Report Lost Item
        </Link>
      </header>

      {flash && (
        <Notice tone="success" onDismiss={() => setFlash(null)}>
          {flash}
        </Notice>
      )}

      {isStudent && (
        <div role="tablist" aria-label="Lost item reports" className="flex gap-2 border-b-2 border-slate-200">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => navigate({ tab: t.id, keyword: '', category: '', status: '' })}
              className={`touch-target -mb-0.5 px-3 sm:px-4 py-2.5 text-sm font-bold border-b-2 rounded-t-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                tab === t.id ? 'border-blue-700 text-blue-900 bg-blue-50/50' : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      <LostItemFilters
        filters={filters}
        statuses={tab === 'mine' ? MY_STATUSES : null}
        onChange={(patch) => navigate(patch)}
        onClear={() => navigate({ keyword: '', category: '', status: '' })}
      />

      <Results query={query} tab={tab} filtered={Boolean(filters.keyword || filters.category || filters.status)} page={page} onPage={(p) => navigate({ page: p })} />
    </div>
  );
}

function Results({ query, tab, filtered, page, onPage }) {
  if (query.isPending) return <LoadingState label="Loading lost items..." variant="cards" />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;

  const { items = [], total = 0, page_size: pageSize = PAGE_SIZE } = query.data;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const updating = query.isPlaceholderData;

  if (items.length === 0) {
    if (filtered) {
      return <EmptyState title="No lost items match your search" message="Try a different keyword or category." />;
    }
    return tab === 'mine' ? (
      <EmptyState
        title="You have not reported anything lost"
        message="If you lose something on campus, report it here. Staff and other students can then help find it."
        action={
          <Link to={ROUTES.lostItemNew} className={primaryButton}>
            Report Lost Item
          </Link>
        }
      />
    ) : (
      <EmptyState
        title="No lost items right now"
        message="Nothing has been reported lost. Found something? Hand it in so its owner can claim it."
        action={
          <Link to={reportNewPath('found')} className={secondaryButton}>
            Report a found item
          </Link>
        }
      />
    );
  }

  return (
    <section aria-label="Lost item reports" aria-busy={updating} className="space-y-5">
      <p className="text-sm text-slate-600" aria-live="polite">
        {total} report{total === 1 ? '' : 's'}
        {updating && <span className="ml-2 text-slate-500">Updating...</span>}
      </p>
      <ul className={`grid gap-4 sm:grid-cols-2 lg:grid-cols-3 transition-opacity ${updating ? 'opacity-60' : ''}`}>
        {items.map((report) => (
          <LostItemCard key={report.id} report={report} to={lostItemPath(report.id)} />
        ))}
      </ul>
      <Pagination page={page} totalPages={totalPages} onPageChange={onPage} disabled={updating} />
    </section>
  );
}
