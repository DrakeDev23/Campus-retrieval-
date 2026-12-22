import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listMyClaims } from '../../api/services/usersService';
import { queryKeys } from '../../api/queryKeys';
import { ROUTES, claimDetailPath } from '../../routes/paths';
import { CLAIM_STATUS } from '../../constants/enums';
import { useNotifications } from '../../hooks/useNotifications';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import StatusListRow from '../../components/ui/StatusListRow';
import { eyebrow } from '../../components/ui/styles';
import Pagination from '../items/Pagination';
import { formatTimestamp } from '../items/format';
import { CLAIM_STATUS_HELP } from './ClaimStatusBadge';

const PAGE_SIZE = 5;

const ClockIcon = (
  <svg className="status-summary__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path strokeLinecap="round" d="M12 7v5l3 2" />
  </svg>
);

export default function MyClaimsList() {
  const [page, setPage] = useState(1);
  const params = { page, pageSize: PAGE_SIZE };
  const query = useQuery({
    queryKey: queryKeys.users.myClaims(params),
    queryFn: ({ signal }) => listMyClaims(params, { signal }),
    placeholderData: keepPreviousData,
  });

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6" aria-labelledby="my-claims-heading">
      <div className="flex items-start justify-between gap-3 pb-5 border-b border-slate-200">
        <div>
          <span className={eyebrow}>My claims</span>
          <h2 id="my-claims-heading" className="mt-1 text-lg font-bold text-slate-900">
            Claim status tracker
          </h2>
        </div>
        <Link to={ROUTES.items} className="action-text-link">
          Browse items &rarr;
        </Link>
      </div>
      <div className="mt-5">
        <Body query={query} />
        {query.data && (
          <div className="mt-5 pt-4 border-t border-slate-100">
            <Pagination
              page={page}
              totalPages={Math.max(1, Math.ceil(query.data.total / PAGE_SIZE))}
              onPageChange={setPage}
              disabled={query.isPlaceholderData}
            />
          </div>
        )}
      </div>
    </section>
  );
}

function SummaryNote({ pendingCount }) {
  if (pendingCount > 0) {
    return (
      <p className="status-summary flex-wrap" role="status">
        {ClockIcon}
        <span>
          {pendingCount} claim{pendingCount === 1 ? '' : 's'} pending review
        </span>
      </p>
    );
  }

  return (
    <p className="status-summary status-summary--clear" role="status">
      No pending claims
    </p>
  );
}

function UnreadBadge({ count }) {
  if (!count) return null;
  return (
    <span className="inline-flex items-center rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white">
      {count} new {count === 1 ? 'message' : 'messages'}
    </span>
  );
}

function Body({ query }) {
  const { unreadByClaim } = useNotifications();
  if (query.isPending) return <LoadingState label="Loading your claims..." variant="rows" />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;

  const claims = query.data.items;
  if (claims.length === 0) {
    return (
      <p className="text-sm text-slate-600 py-4">
        You haven&apos;t claimed any items. Find yours in the catalog and submit a claim.
      </p>
    );
  }

  const approved = claims.filter((c) => c.claim_status === CLAIM_STATUS.APPROVED);
  const pending = claims.filter((c) => c.claim_status === CLAIM_STATUS.PENDING_REVIEW);
  const others = claims.filter((c) => c.claim_status !== CLAIM_STATUS.APPROVED && c.claim_status !== CLAIM_STATUS.PENDING_REVIEW);

  return (
    <div className="space-y-4">
      <SummaryNote pendingCount={pending.length} />

      {approved.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 px-1 mb-1">Ready for pickup</h3>
          <ul>
            {approved.map((claim) => (
              <StatusListRow
                key={claim.id}
                status={claim.claim_status}
                title={claim.item?.title || 'Item'}
                titleTo={claimDetailPath(claim.id)}
                date={`Submitted ${formatTimestamp(claim.submitted_at)}`}
                help={CLAIM_STATUS_HELP[claim.claim_status]}
                badges={unreadByClaim[claim.id] ? <UnreadBadge count={unreadByClaim[claim.id]} /> : null}
              />
            ))}
          </ul>
        </div>
      )}

      {(pending.length > 0 || others.length > 0) && (
        <ul>
          {[...pending, ...others].map((claim) => (
            <StatusListRow
              key={claim.id}
              status={claim.claim_status}
              title={claim.item?.title || 'Item'}
              titleTo={claimDetailPath(claim.id)}
              date={`Submitted ${formatTimestamp(claim.submitted_at)}`}
              help={CLAIM_STATUS_HELP[claim.claim_status]}
              badges={unreadByClaim[claim.id] ? <UnreadBadge count={unreadByClaim[claim.id]} /> : null}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
