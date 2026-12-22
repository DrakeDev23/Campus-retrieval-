import React, { useCallback, useId, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getReport, listReports, reviewReport } from '../../api/services/reportsService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { REPORT_STATUS, REPORT_TYPE, REVIEW_DECISION } from '../../constants/enums';
import { ITEM_CATEGORY, ITEM_CATEGORY_LABEL, categoryLabel } from '../../constants/catalog';
import { adminItemPath, reportDetailPath } from '../../routes/paths';
import EmptyState from '../../components/feedback/EmptyState';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import FormError from '../../components/ui/FormError';
import Notice from '../../components/ui/Notice';
import { cardPadded, dangerButton, fieldClass, labelClass, linkClass, successButton } from '../../components/ui/styles';
import { personName } from '../home/displayName';
import Pagination from '../items/Pagination';
import { formatCalendarDate, formatTimestamp } from '../items/format';
import ReportPhotos from '../reports/ReportPhotos';
import { ReportTypeBadge } from '../reports/ReportStatusBadge';

const PAGE_SIZE = 10;

export default function ReportReviewQueue() {
  const location = useLocation();
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(location.state?.reportId || null);
  const [result, setResult] = useState(null);
  const params = { status: REPORT_STATUS.PENDING_REVIEW, page, pageSize: PAGE_SIZE };

  const query = useQuery({
    queryKey: queryKeys.reports.list(params),
    queryFn: ({ signal }) => listReports(params, { signal }),
    placeholderData: keepPreviousData,
  });

  // Below lg the panel opens under the list, usually off-screen: bring it into view.
  const showPanel = useCallback((el) => {
    if (el && window.matchMedia?.('(max-width: 1023.98px)').matches) el.scrollIntoView?.({ block: 'start' });
  }, []);

  const onReviewed = (report) => {
    setSelectedId(null);
    setResult(report);
  };

  return (
    <div className="space-y-4">
      {result && <ReviewResult report={result} onDismiss={() => setResult(null)} />}
      {query.isPending ? (
        <LoadingState label="Loading pending reports..." variant="rows" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : query.data.items.length === 0 ? (
        <EmptyState title="No reports waiting" message="New found and missing reports from students appear here." />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start">
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              {query.data.total} report{query.data.total === 1 ? '' : 's'} pending, oldest first.
            </p>
            <ul className="space-y-2">
              {query.data.items.map((report) => (
                <li key={report.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(report.id)}
                    aria-pressed={selectedId === report.id}
                    className={`w-full text-left bg-white rounded-xl border p-4 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      selectedId === report.id ? 'border-blue-500 ring-1 ring-blue-500' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">{report.title}</span>
                      <ReportTypeBadge type={report.report_type} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {personName(report.reporter)} · {formatTimestamp(report.created_at)} · {report.photos.length} photo
                      {report.photos.length === 1 ? '' : 's'}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
            <Pagination
              page={page}
              totalPages={Math.max(1, Math.ceil(query.data.total / PAGE_SIZE))}
              onPageChange={setPage}
              disabled={query.isPlaceholderData}
            />
          </div>
          {selectedId ? (
            <div ref={showPanel} className="scroll-mt-20">
              <ReviewPanel key={selectedId} reportId={selectedId} onReviewed={onReviewed} />
            </div>
          ) : (
            <div className={`${cardPadded} text-sm text-slate-500`}>Select a report to review it.</div>
          )}
        </div>
      )}
    </div>
  );
}

function ReviewResult({ report, onDismiss }) {
  const approved = report.report_status === REPORT_STATUS.APPROVED;
  return (
    <Notice tone={approved ? 'success' : 'warning'} onDismiss={onDismiss}>
      “{report.title}” was {approved ? 'approved' : 'rejected'}.{' '}
      {approved && report.item_id && (
        <>
          A catalog item was created.{' '}
          <Link to={adminItemPath(report.item_id)} className="font-semibold underline">
            Manage the item
          </Link>
        </>
      )}
      {approved && report.report_type === REPORT_TYPE.MISSING && 'Missing reports do not create catalog items.'}{' '}
      <Link to={reportDetailPath(report.id)} className="font-semibold underline">
        View report
      </Link>
    </Notice>
  );
}

function ReviewPanel({ reportId, onReviewed }) {
  const id = useId();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.reports.detail(reportId),
    queryFn: ({ signal }) => getReport(reportId, { signal }),
  });
  const [note, setNote] = useState('');
  const [category, setCategory] = useState(null);

  const mutation = useMutation({
    mutationFn: (decision) =>
      reviewReport(reportId, {
        decision,
        reviewNote: note.trim() || undefined,
        category: decision === REVIEW_DECISION.APPROVED && query.data.report_type === REPORT_TYPE.FOUND ? category ?? defaultCategory(query.data) : undefined,
      }),
    onSuccess: (report) => {
      queryClient.setQueryData(queryKeys.reports.detail(reportId), report);
      invalidateKeys(queryClient, queryKeys.reports.all, queryKeys.items.all, queryKeys.users.all);
      onReviewed(report);
    },
    onError: (error) => {
      if (error?.status === 409) invalidateKeys(queryClient, queryKeys.reports.all);
    },
  });

  if (query.isPending) return <LoadingState label="Loading report..." />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;

  const report = query.data;
  const found = report.report_type === REPORT_TYPE.FOUND;
  const pending = report.report_status === REPORT_STATUS.PENDING_REVIEW;
  const categoryValue = category ?? defaultCategory(report);
  const options = Object.entries(ITEM_CATEGORY_LABEL);
  if (!ITEM_CATEGORY_LABEL[categoryValue]) options.push([categoryValue, categoryLabel(categoryValue)]);

  return (
    <section className={`${cardPadded} space-y-5`} aria-labelledby={`${id}-title`}>
      <header>
        <ReportTypeBadge type={report.report_type} />
        <h2 id={`${id}-title`} className="mt-2 text-lg font-bold text-slate-900">
          {report.title}
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Submitted {formatTimestamp(report.created_at)} ·{' '}
          <Link to={reportDetailPath(report.id)} className={linkClass}>
            Full report
          </Link>
        </p>
      </header>

      <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line">{report.description}</p>
      <dl className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-sm">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{found ? 'Found at' : 'Lost at'}</dt>
          <dd className="mt-1 font-medium text-slate-900">{report.location}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Date</dt>
          <dd className="mt-1 font-medium text-slate-900">{formatCalendarDate(report.reported_date)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Reporter</dt>
          <dd className="mt-1 font-medium text-slate-900 break-all">
            {personName(report.reporter)}
            <span className="block text-xs font-normal text-slate-500">
              {report.reporter?.email}
              {report.reporter?.student_id && ` · ID ${report.reporter.student_id}`}
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Category given</dt>
          <dd className="mt-1 font-medium text-slate-900">{report.category ? categoryLabel(report.category) : 'Not set'}</dd>
        </div>
      </dl>

      <ReportPhotos report={report} refetchReport={async () => (await query.refetch()).data} canDelete={pending} />

      {pending ? (
        <div className="space-y-4 border-t border-slate-100 pt-4">
          {found && (
            <div>
              <label htmlFor={`${id}-category`} className={labelClass}>
                Catalog category (used if approved)
              </label>
              <select id={`${id}-category`} value={categoryValue} onChange={(e) => setCategory(e.target.value)} className={fieldClass} disabled={mutation.isPending}>
                {options.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor={`${id}-note`} className={labelClass}>
              Review note (optional, never shown to the student)
            </label>
            <textarea id={`${id}-note`} rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className={fieldClass} disabled={mutation.isPending} />
          </div>
          <p className="text-xs text-slate-500">
            {found
              ? 'Approving lists this item in the catalog as active and moves its photos to the item.'
              : 'Approving records the missing report for matching. It does not create a catalog item.'}
          </p>
          <FormError error={mutation.error} />
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 pt-2">
            <button type="button" className={successButton} disabled={mutation.isPending} onClick={() => mutation.mutate(REVIEW_DECISION.APPROVED)}>
              {found ? 'Approve and list item' : 'Approve'}
            </button>
            <button type="button" className={dangerButton} disabled={mutation.isPending} onClick={() => mutation.mutate(REVIEW_DECISION.REJECTED)}>
              Reject
            </button>
          </div>
        </div>
      ) : (
        <Notice tone="info">This report is no longer pending ({report.report_status}).</Notice>
      )}
    </section>
  );
}

const defaultCategory = (report) => report.category || ITEM_CATEGORY.OTHER;
