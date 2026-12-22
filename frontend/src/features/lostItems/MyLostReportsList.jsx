import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listMyLostItems } from '../../api/services/lostItemsService';
import { queryKeys } from '../../api/queryKeys';
import { ROUTES, lostItemPath } from '../../routes/paths';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import StatusListRow from '../../components/ui/StatusListRow';
import { eyebrow, linkClass } from '../../components/ui/styles';
import Pagination from '../items/Pagination';
import { formatCalendarDate } from '../items/format';
import { LostItemTypeBadge } from './LostItemStatusBadge';

const PAGE_SIZE = 5;

export default function MyLostReportsList() {
  const [page, setPage] = useState(1);
  const params = { page, pageSize: PAGE_SIZE };
  const query = useQuery({
    queryKey: queryKeys.lostItems.mine(params),
    queryFn: ({ signal }) => listMyLostItems(params, { signal }),
    placeholderData: keepPreviousData,
  });

  return (
    <section className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6" aria-labelledby="my-lost-reports-heading">
      <div className="pb-4 border-b border-slate-100">
        <span className={eyebrow}>Lost items</span>
        <h2 id="my-lost-reports-heading" className="mt-1 text-lg font-bold text-slate-900">
          Lost item reports
        </h2>
      </div>
      <div className="mt-4">
        <Body query={query} />
        {query.data && (
          <div className="mt-4">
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

function Body({ query }) {
  if (query.isPending) return <LoadingState label="Loading your lost items..." variant="rows" />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  const reports = query.data.items;
  if (reports.length === 0) {
    return (
      <p className="text-sm text-slate-600">
        You haven&apos;t reported any lost items yet.{' '}
        <Link to={ROUTES.lostItemNew} className={linkClass}>
          Report a lost item
        </Link>
        .
      </p>
    );
  }
  return (
    <ul>
      {reports.map((report) => (
        <StatusListRow
          key={report.id}
          status={report.status}
          title={report.title}
          titleTo={lostItemPath(report.id)}
          date={`Lost on ${formatCalendarDate(report.date_lost)}`}
          badges={<LostItemTypeBadge />}
          actions={
            <Link to={lostItemPath(report.id)} className={linkClass} aria-label={`View details for ${report.title}`}>
              View details
            </Link>
          }
        />
      ))}
    </ul>
  );
}
