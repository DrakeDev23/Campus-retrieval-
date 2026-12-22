import React, { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cancelReport, getReport, updateReport, uploadReportPhoto } from '../../api/services/reportsService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { homePathForRole } from '../../auth/guards';
import { REPORT_STATUS, REPORT_TYPE } from '../../constants/enums';
import { categoryLabel } from '../../constants/catalog';
import { ADMIN_TAB, ROUTES, adminItemPath, adminTabPath, itemDetailPath } from '../../routes/paths';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import FormError from '../../components/ui/FormError';
import Notice from '../../components/ui/Notice';
import PhotoPicker from '../../components/ui/PhotoPicker';
import { fieldErrorsFrom } from '../../components/ui/formErrors';
import { cardPadded, dangerButton, eyebrow, linkClass, primaryButton, secondaryButton } from '../../components/ui/styles';
import { personName } from '../home/displayName';
import { formatCalendarDate, formatTimestamp } from '../items/format';
import ReportFields from './ReportFields';
import ReportPhotos from './ReportPhotos';
import ReportStatusBadge, { ReportTypeBadge } from './ReportStatusBadge';
import { reportCopy, validateReport } from './reportForm';

export default function ReportDetailPage() {
  const { reportId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isAdmin, role } = useCurrentUser();
  const [flash, setFlash] = useState(location.state?.flash || null);

  const query = useQuery({
    queryKey: queryKeys.reports.detail(reportId),
    queryFn: ({ signal }) => getReport(reportId, { signal }),
  });

  const backTo = isAdmin ? adminTabPath(ADMIN_TAB.REPORTS) : homePathForRole(role);
  const backLink = (
    <Link to={backTo} className={linkClass}>
      <span aria-hidden="true">←</span> {isAdmin ? 'Back to report queue' : 'Back to home'}
    </Link>
  );

  if (query.isPending) return <LoadingState label="Loading report..." />;
  if (query.isError) {
    return (
      <div className="space-y-4">
        {backLink}
        <ErrorState error={query.error} onRetry={query.refetch} />
      </div>
    );
  }

  const report = query.data;
  const pending = report.report_status === REPORT_STATUS.PENDING_REVIEW;
  const isOwner = report.user_id === user.id;
  const copy = reportCopy(report.report_type);
  const refetchReport = async () => (await query.refetch()).data;

  const facts = [
    [copy.location, report.location],
    [copy.date, formatCalendarDate(report.reported_date)],
    ['Category', report.category ? categoryLabel(report.category) : 'Not set'],
    ['Submitted', formatTimestamp(report.created_at)],
    ['Reviewed', formatTimestamp(report.reviewed_at)],
    ['Review note', isAdmin ? report.review_note : null],
  ].filter(([, v]) => v);

  return (
    <div className="max-w-4xl space-y-6">
      {backLink}
      {flash && (
        <Notice tone="success" onDismiss={() => setFlash(null)}>
          {flash}
        </Notice>
      )}

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ReportTypeBadge type={report.report_type} />
            <ReportStatusBadge status={report.report_status} />
          </div>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{report.title}</h1>
        </div>
        {pending && isOwner && <CancelReport report={report} onCancelled={() => navigate(ROUTES.myReports, { replace: true })} />}
      </header>

      <Outcome report={report} isAdmin={isAdmin} onReview={() => navigate(adminTabPath(ADMIN_TAB.REPORTS), { state: { reportId: report.id } })} />

      <section className={`${cardPadded} space-y-4`}>
        <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line">{report.description}</p>
        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 border-t border-slate-100 pt-4">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
              <dd className="mt-1 text-sm font-medium text-slate-900 break-words">{value}</dd>
            </div>
          ))}
          {isAdmin && report.reporter && (
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Reporter</dt>
              <dd className="mt-1 text-sm font-medium text-slate-900 break-all">
                {personName(report.reporter)}
                <span className="block text-xs font-normal text-slate-500">{report.reporter.email}</span>
              </dd>
            </div>
          )}
        </dl>
      </section>

      <section className={`${cardPadded} space-y-4`} aria-labelledby="report-photos-heading">
        <h2 id="report-photos-heading" className="text-base font-semibold text-slate-900">
          Photos
        </h2>
        <ReportPhotos report={report} refetchReport={refetchReport} canDelete={pending && (isOwner || isAdmin)} />
        {pending && (isOwner || isAdmin) && <AddReportPhoto reportId={report.id} />}
      </section>

      {pending && (isOwner || isAdmin) && <EditReport report={report} />}
    </div>
  );
}

function Outcome({ report, isAdmin, onReview }) {
  if (report.report_status === REPORT_STATUS.PENDING_REVIEW) {
    return (
      <Notice tone="info">
        {isAdmin ? (
          <>
            This report is waiting for review.{' '}
            <button type="button" onClick={onReview} className="font-semibold underline">
              Review it in the queue
            </button>
          </>
        ) : (
          'Staff have not reviewed this report yet. You can still edit it, add photos, or cancel it.'
        )}
      </Notice>
    );
  }
  if (report.report_status === REPORT_STATUS.APPROVED && report.report_type === REPORT_TYPE.FOUND && report.item_id) {
    return (
      <Notice tone="success">
        Approved and added to the catalog.{' '}
        <Link to={isAdmin ? adminItemPath(report.item_id) : itemDetailPath(report.item_id)} className="font-semibold underline">
          {isAdmin ? 'Manage the item' : 'View the listing'}
        </Link>
        {!isAdmin && ' (the listing disappears once the owner claims it).'}
      </Notice>
    );
  }
  if (report.report_status === REPORT_STATUS.APPROVED) {
    return <Notice tone="success">Approved. Staff will use this report to match items that are turned in.</Notice>;
  }
  return (
    <Notice tone="warning">
      {report.report_status === REPORT_STATUS.REJECTED ? 'This report was not approved.' : 'This report was cancelled.'}
    </Notice>
  );
}

function CancelReport({ report, onCancelled }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({
    mutationFn: () => cancelReport(report.id),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: queryKeys.reports.detail(report.id) });
      invalidateKeys(queryClient, queryKeys.reports.all, queryKeys.users.all);
      setOpen(false);
      onCancelled();
    },
  });
  return (
    <>
      <button type="button" className={dangerButton} onClick={() => setOpen(true)}>
        Cancel report
      </button>
      <ConfirmDialog
        open={open}
        title="Cancel and delete this report?"
        confirmLabel="Delete report"
        cancelLabel="Keep it"
        tone="danger"
        busy={mutation.isPending}
        onConfirm={() => mutation.mutate()}
        onCancel={() => {
          setOpen(false);
          mutation.reset();
        }}
      >
        <p>
          &ldquo;{report.title}&rdquo; will be withdrawn from review and permanently deleted. This cannot be undone.
        </p>
        <FormError error={mutation.error} />
      </ConfirmDialog>
    </>
  );
}

function AddReportPhoto({ reportId }) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState(null);
  const mutation = useMutation({
    mutationFn: () => uploadReportPhoto(reportId, file),
    onSuccess: () => {
      setFile(null);
      invalidateKeys(queryClient, queryKeys.reports.all, queryKeys.users.all);
    },
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (file) mutation.mutate();
      }}
      className="space-y-3 border-t border-slate-100 pt-4"
    >
      <PhotoPicker label="Add a photo" file={file} onChange={setFile} disabled={mutation.isPending} />
      <FormError error={mutation.error} />
      {mutation.isSuccess && !file && <p className="text-sm text-emerald-700" role="status">Photo added.</p>}
      <button type="submit" className={secondaryButton} disabled={!file || mutation.isPending}>
        {mutation.isPending ? 'Uploading...' : 'Upload photo'}
      </button>
    </form>
  );
}

const editable = (r) => ({
  title: r.title,
  description: r.description,
  location: r.location,
  reported_date: r.reported_date,
  category: r.category || '',
});

function EditReport({ report }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(() => editable(report));
  const [errors, setErrors] = useState({});

  const mutation = useMutation({
    mutationFn: () => {
      const original = editable(report);
      const changes = {};
      for (const [key, value] of Object.entries(values)) {
        const next = typeof value === 'string' && key !== 'reported_date' ? value.trim() : value;
        if (next !== original[key]) changes[key] = key === 'category' && !next ? null : next;
      }
      return Object.keys(changes).length ? updateReport(report.id, changes) : Promise.resolve(report);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.reports.detail(report.id), updated);
      invalidateKeys(queryClient, queryKeys.reports.all, queryKeys.users.all);
      setOpen(false);
    },
    onError: (error) => setErrors(fieldErrorsFrom(error)),
  });

  if (!open) {
    return (
      <div>
        <button
          type="button"
          className={secondaryButton}
          onClick={() => {
            setValues(editable(report));
            setErrors();
            setOpen(true);
          }}
        >
          Edit details
        </button>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const found = validateReport(values);
        setErrors(found);
        if (!Object.keys(found).length) mutation.mutate();
      }}
      className={`${cardPadded} space-y-5`}
      aria-labelledby="edit-report-heading"
    >
      <div>
        <span className={eyebrow}>Pending report</span>
        <h2 id="edit-report-heading" className="mt-1 text-base font-semibold text-slate-900">
          Edit details
        </h2>
      </div>
      <ReportFields
        idPrefix="edit-report"
        type={report.report_type}
        values={values}
        errors={errors}
        onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
        disabled={mutation.isPending}
      />
      <FormError error={mutation.error} />
      <div className="flex gap-3">
        <button type="submit" className={primaryButton} disabled={mutation.isPending}>
          {mutation.isPending ? 'Saving...' : 'Save changes'}
        </button>
        <button type="button" className={secondaryButton} onClick={() => setOpen(false)} disabled={mutation.isPending}>
          Discard
        </button>
      </div>
    </form>
  );
}
