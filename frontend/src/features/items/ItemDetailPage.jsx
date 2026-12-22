import React from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getItem } from '../../api/services/itemsService';
import { queryKeys } from '../../api/queryKeys';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { ITEM_STATUS } from '../../constants/enums';
import { categoryLabel } from '../../constants/catalog';
import { ROUTES, adminItemClaimsPath, adminItemPath, claimDetailPath, claimItemPath } from '../../routes/paths';
import EmptyState from '../../components/feedback/EmptyState';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import { primaryButton, secondaryButton, linkClass } from '../../components/ui/styles';
import { useActiveClaim } from '../claims/useActiveClaim';
import ItemPhotoGallery from './ItemPhotoGallery';
import ItemStatusBadge from './ItemStatusBadge';
import { formatCalendarDate, formatTimestamp } from './format';

export default function ItemDetailPage() {
  const { itemId } = useParams();
  const location = useLocation();
  const { isStudent, isAdmin } = useCurrentUser();

  const returnSearch = typeof location.state?.returnSearch === 'string' ? location.state.returnSearch : '';
  const backTo = returnSearch ? `${ROUTES.items}?${returnSearch}` : ROUTES.items;

  const activeClaim = useActiveClaim(itemId, isStudent);

  const query = useQuery({
    queryKey: queryKeys.items.detail(itemId),
    queryFn: ({ signal }) => getItem(itemId, { signal }),
  });

  const backLink = (
    <Link to={backTo} className={linkClass}>
      <span aria-hidden="true">←</span> Back to results
    </Link>
  );

  if (query.isPending) return <LoadingState label="Loading item..." />;

  if (query.isError) {
    if (query.error?.status === 404) {
      return (
        <div className="space-y-4">
          {backLink}
          <EmptyState
            title="Item not found"
            message="This item doesn't exist or is no longer listed. Items leave the catalog once they are claimed or returned to their owner."
            action={
              <Link to={ROUTES.items} className={primaryButton}>
                Browse found items
              </Link>
            }
          />
        </div>
      );
    }
    return (
      <div className="space-y-4">
        {backLink}
        <ErrorState error={query.error} onRetry={query.refetch} />
      </div>
    );
  }

  const item = query.data;
  const isOwnReport = Boolean(item.is_own_report);
  const canClaim = isStudent && !isOwnReport && item.item_status === ITEM_STATUS.ACTIVE;
  const facts = [
    ['Found at', item.location_found_or_lost || 'Not recorded'],
    ['Found on', formatCalendarDate(item.found_date)],
    ['Listed', formatTimestamp(item.created_at)],
    ['Last updated', formatTimestamp(item.updated_at)],
  ].filter(([, value]) => value);

  return (
    <div className="space-y-6">
      {backLink}
      <article className="grid gap-8 lg:grid-cols-2">
        <ItemPhotoGallery itemId={item.id} title={item.title} privacyShield={Boolean(item.is_sensitive)} />

        <div className="space-y-6">
          <header>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-500">{categoryLabel(item.category)}</span>
              {item.item_status !== ITEM_STATUS.ACTIVE && <ItemStatusBadge status={item.item_status} />}
            </div>
            <h1 className="mt-2 text-3xl font-extrabold text-slate-900 tracking-tight">{item.title}</h1>
          </header>

          {item.description && (
            <p className="text-base leading-relaxed text-slate-700 whitespace-pre-line border-l-4 border-slate-200 pl-4">
              {item.description}
            </p>
          )}

          <dl className="grid grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-5 shadow-sm">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs font-bold uppercase tracking-wide text-slate-600">{label}</dt>
                <dd className="mt-1.5 text-sm font-semibold text-slate-900">{value}</dd>
              </div>
            ))}
          </dl>

          {canClaim && (
            <div className="bg-white border-2 border-blue-700 rounded-xl p-6 shadow-md">
              <div className="flex items-start gap-3">
                <svg className="w-6 h-6 text-blue-700 shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <div className="flex-1 min-w-0">
                  <h2 className="text-lg font-bold text-slate-900">Is this yours?</h2>
                  <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                    Submit a claim with details only the owner would know. Campus Security reviews every claim before the item is released for pickup.
                  </p>
                  {activeClaim.claim ? (
                    <>
                      <button type="button" disabled className={`${primaryButton} mt-4 w-full sm:w-auto`}>
                        Claim submitted
                      </button>
                      <p className="mt-2 text-sm text-slate-600" role="status">
                        You already have a claim on this item. You can claim it again only if staff reject it.{' '}
                        <Link to={claimDetailPath(activeClaim.claim.id)} className={linkClass}>
                          View my claim
                        </Link>
                      </p>
                    </>
                  ) : (
                    <Link to={claimItemPath(item.id)} className={`${primaryButton} mt-4 w-full sm:w-auto`}>
                      Claim Item
                    </Link>
                  )}
                </div>
              </div>
            </div>
          )}

          {isStudent && isOwnReport && item.item_status === ITEM_STATUS.ACTIVE && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-5">
              <p className="text-sm font-semibold text-slate-900">Your Report</p>
              <p className="mt-1 text-sm text-slate-600">You reported this found item, so you cannot claim it. Staff will return it to its owner.</p>
            </div>
          )}

          {isAdmin && (
            <div className="flex flex-col sm:flex-row gap-3 bg-slate-50 border border-slate-200 rounded-xl p-5">
              <Link to={adminItemPath(item.id)} className={primaryButton}>
                Manage item
              </Link>
              <Link to={adminItemClaimsPath(item.id)} className={secondaryButton}>
                Claims{item.pending_claim_count ? ` (${item.pending_claim_count} pending)` : ''}
              </Link>
            </div>
          )}

          {!canClaim && !isAdmin && item.item_status === ITEM_STATUS.CLAIMED && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-5">
              <div className="flex items-start gap-3">
                <svg className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <div>
                  <p className="text-sm font-semibold text-slate-900">This item has been claimed</p>
                  <p className="mt-1 text-sm text-slate-600">The item is awaiting pickup at the Campus Security Desk.</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </article>
    </div>
  );
}
