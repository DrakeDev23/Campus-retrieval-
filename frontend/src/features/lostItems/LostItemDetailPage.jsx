import React, { useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  closeLostItem,
  getLostItem,
  removeLostItemPhoto,
  replaceLostItemPhoto,
  updateLostItem,
} from '../../api/services/lostItemsService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { LOST_ITEM_STATUS, LOST_ITEM_STATUS_HELP } from '../../constants/enums';
import { categoryLabel } from '../../constants/catalog';
import { ROUTES, adminLostItemPath, reportNewPath } from '../../routes/paths';
import EmptyState from '../../components/feedback/EmptyState';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import FormError from '../../components/ui/FormError';
import Notice from '../../components/ui/Notice';
import PhotoPicker from '../../components/ui/PhotoPicker';
import { fieldErrorsFrom } from '../../components/ui/formErrors';
import { cardPadded, dangerButton, eyebrow, linkClass, primaryButton, secondaryButton } from '../../components/ui/styles';
import ClaimMessagesThread from '../claims/ClaimMessagesThread';
import { formatCalendarDate, formatTimestamp } from '../items/format';
import LostItemFields from './LostItemFields';
import LostItemPhoto from './LostItemPhoto';
import LostItemStatusBadge, { LostItemTypeBadge } from './LostItemStatusBadge';
import { LOST_ITEM_MESSAGES } from './messageSource';
import { editableLostItem, lostItemChanges, validateLostItem } from './lostItemForm';

const FINAL = [LOST_ITEM_STATUS.RECOVERED, LOST_ITEM_STATUS.CLOSED];

export default function LostItemDetailPage() {
  const { lostItemId } = useParams();
  const location = useLocation();
  const { isAdmin } = useCurrentUser();
  const [flash, setFlash] = useState(location.state?.flash || null);

  const query = useQuery({
    queryKey: queryKeys.lostItems.detail(lostItemId),
    queryFn: ({ signal }) => getLostItem(lostItemId, { signal }),
    enabled: !isAdmin,
  });

  if (isAdmin) return <Navigate to={adminLostItemPath(lostItemId)} replace />;

  const backLink = (
    <Link to={ROUTES.lostItems} className={linkClass}>
      <span aria-hidden="true">←</span> Back to lost items
    </Link>
  );

  if (query.isPending) return <LoadingState label="Loading report..." />;
  if (query.isError) {
    if (query.error?.status === 404) {
      return (
        <div className="space-y-4">
          {backLink}
          <EmptyState
            title="Report not found"
            message="This lost-item report does not exist or is no longer active."
            action={
              <Link to={ROUTES.lostItems} className={primaryButton}>
                Back to lost items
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

  const report = query.data;
  const mine = report.is_mine;
  const final = FINAL.includes(report.status);
  const open = report.status === LOST_ITEM_STATUS.OPEN;
  const facts = [
    ['Category', categoryLabel(report.category)],
    ['Last known location', report.last_known_location],
    ['Date lost', formatCalendarDate(report.date_lost)],
    ['Reported', formatTimestamp(report.created_at)],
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
            <LostItemTypeBadge />
            <LostItemStatusBadge status={report.status} />
          </div>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{report.title}</h1>
        </div>
        {mine && !final && <CloseReport report={report} onClosed={() => setFlash('Report closed.')} />}
      </header>

      {mine && (
        <Notice tone={report.status === LOST_ITEM_STATUS.POTENTIAL_MATCH ? 'warning' : report.status === LOST_ITEM_STATUS.RECOVERED ? 'success' : 'info'}>
          {LOST_ITEM_STATUS_HELP[report.status]}
          {report.status === LOST_ITEM_STATUS.POTENTIAL_MATCH && ' Nothing is decided until staff verify that the item is yours. Use the messages below.'}
        </Notice>
      )}

      <section className={`${cardPadded} space-y-4`}>
        <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto]">
          <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line">{report.description}</p>
          {report.photo && (
            <LostItemPhoto
              photo={report.photo}
              alt={`Photo of ${report.title}`}
              className="h-40 w-full rounded-xl border border-slate-200 sm:w-52"
              onExpired={query.refetch}
            />
          )}
        </div>
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-slate-100 pt-4">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
              <dd className="mt-1 text-sm font-medium text-slate-900 break-words">{value}</dd>
            </div>
          ))}
        </dl>
        {mine && report.identifying_details && (
          <div className="border-t border-slate-100 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Identifying details (only you and staff can see this)</p>
            <p className="mt-1 text-sm text-slate-800 whitespace-pre-line">{report.identifying_details}</p>
          </div>
        )}
      </section>

      {!mine && <HelpOut />}

      {mine && open && <PhotoControls report={report} />}
      {mine && open && <EditReport report={report} />}

      {mine && (
        <section className={cardPadded} aria-labelledby="lost-messages-heading">
          <h2 id="lost-messages-heading" className="mb-3 text-base font-semibold text-slate-900">
            Messages with campus staff
          </h2>
          <ClaimMessagesThread claimId={report.id} closed={final} source={LOST_ITEM_MESSAGES} />
        </section>
      )}
    </div>
  );
}

/** Other students cannot claim a lost item. If they found it, the found-item workflow is the way to help. */
function HelpOut() {
  return (
    <section className={`${cardPadded} flex flex-wrap items-center justify-between gap-4`} aria-labelledby="help-heading">
      <div className="max-w-xl">
        <h2 id="help-heading" className="text-base font-semibold text-slate-900">
          Think you found this?
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Hand the item in and report it as found. Staff will compare it with this report and contact the owner. Their contact details are never shared.
        </p>
      </div>
      <Link to={reportNewPath('found')} className={primaryButton}>
        Report a found item
      </Link>
    </section>
  );
}

function CloseReport({ report, onClosed }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({
    mutationFn: () => closeLostItem(report.id),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.lostItems.detail(report.id), updated);
      invalidateKeys(queryClient, queryKeys.lostItems.all);
      setOpen(false);
      onClosed();
    },
  });
  return (
    <>
      <button type="button" className={dangerButton} onClick={() => setOpen(true)}>
        Close report
      </button>
      <ConfirmDialog
        open={open}
        title="Close this report?"
        confirmLabel="Close report"
        cancelLabel="Keep it open"
        tone="danger"
        busy={mutation.isPending}
        onConfirm={() => mutation.mutate()}
        onCancel={() => {
          setOpen(false);
          mutation.reset();
        }}
      >
        <p>“{report.title}” will no longer be shown to other students. This cannot be undone; you would need to submit a new report.</p>
        <FormError error={mutation.error} />
      </ConfirmDialog>
    </>
  );
}

function PhotoControls({ report }) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState(null);
  const done = (updated) => {
    queryClient.setQueryData(queryKeys.lostItems.detail(report.id), updated);
    invalidateKeys(queryClient, queryKeys.lostItems.all);
  };
  const upload = useMutation({
    mutationFn: () => replaceLostItemPhoto(report.id, file),
    onSuccess: (updated) => {
      setFile(null);
      done(updated);
    },
  });
  const remove = useMutation({ mutationFn: () => removeLostItemPhoto(report.id), onSuccess: done });
  const busy = upload.isPending || remove.isPending;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (file) upload.mutate();
      }}
      className={`${cardPadded} space-y-3`}
      aria-label="Photo"
    >
      <PhotoPicker label={report.photo ? 'Replace photo' : 'Add a photo'} file={file} onChange={setFile} disabled={busy} />
      <FormError error={upload.error || remove.error} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={secondaryButton} disabled={!file || busy}>
          {upload.isPending ? 'Uploading...' : 'Upload photo'}
        </button>
        {report.photo && (
          <button type="button" className={dangerButton} disabled={busy} onClick={() => remove.mutate()}>
            {remove.isPending ? 'Removing...' : 'Remove photo'}
          </button>
        )}
      </div>
    </form>
  );
}

function EditReport({ report }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(() => editableLostItem(report));
  const [errors, setErrors] = useState({});

  const mutation = useMutation({
    mutationFn: () => {
      const changes = lostItemChanges(editableLostItem(report), values);
      return Object.keys(changes).length ? updateLostItem(report.id, changes) : Promise.resolve(report);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.lostItems.detail(report.id), updated);
      invalidateKeys(queryClient, queryKeys.lostItems.all);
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
            setValues(editableLostItem(report));
            setErrors({});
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
        const found = validateLostItem(values);
        setErrors(found);
        if (!Object.keys(found).length) mutation.mutate();
      }}
      className={`${cardPadded} space-y-5`}
      aria-labelledby="edit-lost-heading"
    >
      <div>
        <span className={eyebrow}>Open report</span>
        <h2 id="edit-lost-heading" className="mt-1 text-base font-semibold text-slate-900">
          Edit details
        </h2>
      </div>
      <LostItemFields idPrefix="edit-lost" values={values} errors={errors} onChange={(patch) => setValues((v) => ({ ...v, ...patch }))} disabled={mutation.isPending} />
      {Object.keys(errors).length === 0 && <FormError error={mutation.error} />}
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
