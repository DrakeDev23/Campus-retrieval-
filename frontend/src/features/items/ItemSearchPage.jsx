import React, { useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listItems } from '../../api/services/itemsService';
import { queryKeys } from '../../api/queryKeys';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { PAGINATION } from '../../constants/enums';
import { ROUTES } from '../../routes/paths';
import EmptyState from '../../components/feedback/EmptyState';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import Notice from '../../components/ui/Notice';
import { linkClass } from '../../components/ui/styles';
import ItemFilters from './ItemFilters';
import ItemResultCard from './ItemResultCard';
import Pagination from './Pagination';
import { hasActiveFilters, readItemSearch, toSearchParams } from './searchParams';
import { useActiveClaims } from '../claims/useActiveClaim';

const PAGE_SIZE = 6;
const linkButton = 'touch-target inline-flex items-center px-4 py-2 rounded-lg bg-white border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50';

export default function ItemSearchPage() {
  const { isAdmin, isStudent } = useCurrentUser();
  const { byItem: activeClaims } = useActiveClaims(isStudent);
  const location = useLocation();
  const [flash, setFlash] = useState(location.state?.flash || null);
  const [searchParams, setSearchParams] = useSearchParams();
  const search = useMemo(() => readItemSearch(searchParams), [searchParams]);
  const returnSearch = toSearchParams(search).toString();

  const query = useQuery({
    queryKey: queryKeys.items.list(search),
    queryFn: ({ signal }) => listItems({ ...search, pageSize: PAGE_SIZE }, { signal }),
    placeholderData: keepPreviousData,
  });

  const navigate = (next) => setSearchParams(toSearchParams(next));
  const updateFilters = (patch) => navigate({ ...search, ...patch, page: PAGINATION.DEFAULT_PAGE });
  const clearFilters = () => navigate({ page: PAGINATION.DEFAULT_PAGE });
  const goToPage = (page) => {
    navigate({ ...search, page });
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="space-y-6">
      <Link to={ROUTES.catalog} className={linkClass}>
        <span aria-hidden="true">←</span> Back to catalog
      </Link>
      <header>
        <h1 className="text-2xl font-bold text-slate-900">{isAdmin ? 'Items' : 'Found items'}</h1>
        <p className="mt-1 text-sm text-slate-600">
          {isAdmin
            ? 'All catalog items, including claimed, resolved and archived ones.'
            : 'Items turned in on campus that are waiting for their owners. Open an item to see photos and claim it.'}
        </p>
      </header>

      {flash && (
        <Notice tone="success" onDismiss={() => setFlash(null)}>
          {flash}
        </Notice>
      )}

      <ItemFilters search={search} onChange={updateFilters} onClear={clearFilters} />

      <Results
        query={query}
        search={search}
        returnSearch={returnSearch}
        onClear={clearFilters}
        onPageChange={goToPage}
        isAdmin={isAdmin}
        activeClaims={activeClaims}
      />
    </div>
  );
}

function Results({ query, search, returnSearch, onClear, onPageChange, isAdmin, activeClaims }) {
  if (query.isPending) return <LoadingState label="Searching items..." variant="cards" />;

  if (query.isError) {
    const action = [400, 422].includes(query.error?.status) && (
      <button type="button" onClick={onClear} className={linkButton}>
        Reset search
      </button>
    );
    return <ErrorState error={query.error} onRetry={query.refetch} action={action || null} />;
  }

  const { items = [], total = 0, page_size: pageSize = PAGE_SIZE } = query.data;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const updating = query.isPlaceholderData;

  if (items.length === 0) {
    if (total > 0) {
      return (
        <EmptyState
          title="This page is past the end of the results"
          message={`There ${total === 1 ? 'is 1 result' : `are ${total} results`} across ${totalPages} page${totalPages === 1 ? '' : 's'}.`}
          action={
            <Link to={`${ROUTES.items}?${toSearchParams({ ...search, page: totalPages })}`} className={linkButton}>
              Go to the last page
            </Link>
          }
        />
      );
    }
    return hasActiveFilters(search) ? (
      <EmptyState
        title="No items match your search"
        message="Try a different keyword (room numbers work too), or widen the category, building or date filter. New items are added as they are turned in."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={onClear} className={linkButton}>
              Clear filters
            </button>
            {!isAdmin && (
              <Link to={ROUTES.lostItemNew} className={linkButton}>
                Report a lost item
              </Link>
            )}
          </div>
        }
      />
    ) : (
      <EmptyState title="No items yet" message="Nothing has been turned in yet. Check back later." />
    );
  }

  const first = (search.page - 1) * pageSize + 1;
  const last = first + items.length - 1;

  return (
    <section aria-label="Search results" aria-busy={updating} className="space-y-5">
      <p className="text-sm text-slate-600" aria-live="polite">
        Showing {first}–{last} of {total} item{total === 1 ? '' : 's'}
        {updating && <span className="ml-2 text-slate-500">Updating...</span>}
      </p>
      <ul className={`grid gap-4 sm:grid-cols-2 lg:grid-cols-3 transition-opacity ${updating ? 'opacity-60' : ''}`}>
        {items.map((item) => (
          <ItemResultCard key={item.id} item={item} returnSearch={returnSearch} isAdmin={isAdmin} hasActiveClaim={activeClaims.has(item.id)} />
        ))}
      </ul>
      <Pagination page={search.page} totalPages={totalPages} onPageChange={onPageChange} disabled={updating} />
    </section>
  );
}
