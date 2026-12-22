import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listMyReports } from '../../api/services/usersService';
import { cancelReport } from '../../api/services/reportsService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { REPORT_STATUS } from '../../constants/enums';
import { reportDetailPath } from '../../routes/paths';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import FormError from '../../components/ui/FormError';
import StatusListRow from '../../components/ui/StatusListRow';
import { eyebrow, linkClass } from '../../components/ui/styles';
import Pagination from '../items/Pagination';
import { formatCalendarDate } from '../items/format';
import { ReportTypeBadge } from './ReportStatusBadge';

const PAGE_SIZE = 5;

export default function MyReportsList() {
  const [page, setPage] = useState(1);
  const [cancelling, setCancelling] = useState(null);
  const queryClient = useQueryClient();
  const params = { page, pageSize: PAGE_SIZE };
  const query = useQuery({
    queryKey: queryKeys.users.myReports(params),
    queryFn: ({ signal }) => listMyReports(params, { signal }),
    placeholderData: keepPreviousData,
  });

  const cancel = useMutation({
    mutationFn: (reportId) => cancelReport(reportId),
    onSuccess: () => {
      setCancelling(null);
      if (query.data?.items?.length === 1 && page > 1) {
        setPage((p) => p - 1);
      }
      invalidateKeys(queryClient, queryKeys.users.all, queryKeys.reports.all);
    },
  });

  return (
    <section className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6" aria-labelledby="my-reports-heading">
      <div className="pb-4 border-b border-slate-100">
        <span className={eyebrow}>Found items</span>
        <h2 id="my-reports-heading" className="mt-1 text-lg font-bold text-slate-900">
          Found item reports
        </h2>
      </div>
      <div className="mt-4">
        <Body query={query} onCancel={setCancelling} />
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
      <ConfirmDialog
        open={Boolean(cancelling)}
        title="Cancel and delete this report?"
        confirmLabel="Delete report"
        cancelLabel="Keep it"
        tone="danger"
        busy={cancel.isPending}
        onConfirm={() => cancel.mutate(cancelling.id)}
        onCancel={() => {
          setCancelling(null);
          cancel.reset();
        }}
      >
        <p>“{cancelling?.title}” will be withdrawn from review and permanently deleted. This cannot be undone.</p>
        <FormError error={cancel.error} />
      </ConfirmDialog>
    </section>
  );
}

function Body({ query, onCancel }) {
  if (query.isPending) return <LoadingState label="Loading your reports..." variant="rows" />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  const reports = query.data.items;
  if (reports.length === 0) {
    return (
      <p className="text-sm text-slate-600">
        You haven&apos;t reported any found items yet.
      </p>
    );
  }
  return (
    <ul>
      {reports.map((report) => (
        <StatusListRow
          key={report.id}
          status={report.report_status}
          title={report.title}
          titleTo={reportDetailPath(report.id)}
          date={formatCalendarDate(report.reported_date)}
          badges={<ReportTypeBadge type={report.report_type} />}
          actions={
            <div className="flex items-center gap-3">
              <Link
                to={reportDetailPath(report.id)}
                className={linkClass}
                aria-label={`Manage item ${report.title}`}
              >
                Manage item
              </Link>
              {report.report_status === REPORT_STATUS.PENDING_REVIEW && (
                <button
                  type="button"
                  onClick={() => onCancel(report)}
                  className="action-danger-link"
                  aria-label={`Cancel report ${report.title}`}
                >
                  Cancel
                </button>
              )}
            </div>
          }
        />
      ))}
    </ul>
  );
}
