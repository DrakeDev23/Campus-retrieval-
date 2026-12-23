import React, { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listItems, updateItemStatus } from '../../api/services/itemsService';
import { listItemClaims } from '../../api/services/claimsService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { CLAIM_STATUS, ITEM_STATUS } from '../../constants/enums';
import { categoryLabel } from '../../constants/catalog';
import { adminItemPath, claimDetailPath } from '../../routes/paths';
import EmptyState from '../../components/feedback/EmptyState';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import FormError from '../../components/ui/FormError';
import Notice from '../../components/ui/Notice';
import { cardPadded, dangerButton, fieldClass, labelClass, linkClass, successButton } from '../../components/ui/styles';
import { personName } from '../home/displayName';
import StudentIdBadge from './StudentIdBadge';
import Pagination from '../items/Pagination';
import { formatTimestamp } from '../items/format';
import { SendPickupQrButton, useHandover } from '../claims/HandoverQrCard';
import { handoverErrorMessage } from '../claims/handoverErrors';
import { useFeatures } from '../../hooks/useFeatures';
import ScanHandover from './ScanHandover';
import VerifyPinForm from './VerifyPinForm';

const PAGE_SIZE = 20;

export default function HandoverQueue() {
  const { pickupPin } = useFeatures();
  const [page, setPage] = useState(1);
  const [done, setDone] = useState(null);
  const onDone = (title, kind = 'handed over') => setDone({ title, kind });
  const params = { status: ITEM_STATUS.CLAIMED, sort: 'updated_at', page, pageSize: PAGE_SIZE };
  const query = useQuery({
    queryKey: queryKeys.items.list(params),
    queryFn: ({ signal }) => listItems(params, { signal }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-4">
      <ScanHandover onDone={onDone} />
      {done && (
        <Notice tone="success" onDismiss={() => setDone(null)}>
          {done.kind === 'released'
            ? `“${done.title}” was released and is available in the catalog again.`
            : `Handover of “${done.title}” confirmed. The item is resolved and the claim is closed.`}
        </Notice>
      )}
      {query.isPending ? (
        <LoadingState label="Loading items awaiting pickup..." variant="rows" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : query.data.items.length === 0 ? (
        <EmptyState title="Nothing awaiting pickup" message="Items appear here after a claim is approved." />
      ) : (
        <>
          <p className="text-sm text-slate-600">
            Send the student their pickup QR code, scan it above when they arrive, check their physical ID and confirm.
            {pickupPin ? ' The legacy 6-digit PIN is still accepted during the transition.' : ''} Use manual handover only when the QR code cannot be scanned.
          </p>
          <ul className="grid gap-4 md:grid-cols-2">
            {query.data.items.map((item) => (
              <HandoverCard key={item.id} item={item} onDone={onDone} pickupPin={pickupPin} />
            ))}
          </ul>
          <Pagination page={page} totalPages={Math.max(1, Math.ceil(query.data.total / PAGE_SIZE))} onPageChange={setPage} disabled={query.isPlaceholderData} />
        </>
      )}
    </div>
  );
}

function HandoverCard({ item, onDone, pickupPin }) {
  const id = useId();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [idChecked, setIdChecked] = useState(false);
  const claimsQuery = useQuery({
    queryKey: queryKeys.claims.forItem(item.id),
    queryFn: ({ signal }) => listItemClaims(item.id, { signal }),
  });
  const approved = claimsQuery.data?.find((c) => c.claim_status === CLAIM_STATUS.APPROVED) || null;

  const mutation = useMutation({
    mutationFn: () => updateItemStatus(item.id, { itemStatus: ITEM_STATUS.RESOLVED, note: reason.trim(), idVerified: idChecked }),
    onSuccess: () => {
      setOpen(false);
      setReason('');
      setIdChecked(false);
      invalidateKeys(queryClient, queryKeys.items.all, queryKeys.claims.all, queryKeys.users.all, queryKeys.handover.all);
      onDone(item.title);
    },
    onError: (error) => {
      if ([409, 422].includes(error?.status)) invalidateKeys(queryClient, queryKeys.items.all, queryKeys.claims.all);
    },
  });

  const release = useMutation({
    mutationFn: () => updateItemStatus(item.id, { itemStatus: ITEM_STATUS.ACTIVE, note: note.trim() || undefined }),
    onSuccess: () => {
      setReleasing(false);
      invalidateKeys(queryClient, queryKeys.items.all, queryKeys.claims.all, queryKeys.users.all, queryKeys.handover.all);
      onDone(item.title, 'released');
    },
    onError: (error) => {
      if ([409, 422].includes(error?.status)) invalidateKeys(queryClient, queryKeys.items.all, queryKeys.claims.all);
    },
  });

  return (
    <li className={`${cardPadded} space-y-4`} aria-labelledby={`${id}-title`}>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">{categoryLabel(item.category)}</p>
        <h3 id={`${id}-title`} className="mt-1 text-base font-semibold text-slate-900">
          {item.title}
        </h3>
        <p className="text-xs text-slate-500">
          {item.location_found_or_lost} · claimed {formatTimestamp(item.updated_at)} ·{' '}
          <Link to={adminItemPath(item.id)} className="underline">
            manage
          </Link>
        </p>
      </div>
      {claimsQuery.isPending ? (
        <LoadingState label="Loading approved claim..." />
      ) : claimsQuery.isError ? (
        <ErrorState error={claimsQuery.error} onRetry={claimsQuery.refetch} />
      ) : approved ? (
        <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-4">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Claimant</dt>
            <dd className="mt-1 text-sm font-medium text-slate-900">{personName(approved.claimant)}</dd>
            <dd className="text-xs text-slate-500 break-all">
              {approved.claimant?.email}
              {approved.claimant?.student_id && ` · ID ${approved.claimant.student_id}`}
            </dd>
            <dd className="mt-1">
              <StudentIdBadge person={approved.claimant} />
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Pickup reference</dt>
            <dd className="mt-1 font-mono text-xl font-bold tracking-widest text-slate-900">{approved.pickup_reference}</dd>
          </div>
          <div className="col-span-2">
            <Link to={claimDetailPath(approved.id)} className={linkClass}>
              Open claim and messages
            </Link>
          </div>
        </dl>
      ) : (
        <p className="text-sm text-amber-800">No approved claim found for this item.</p>
      )}
      {approved && <QrStatus claim={approved} />}
      {approved && pickupPin && <VerifyPinForm claimId={approved.id} onVerified={() => onDone(item.title)} />}
      {mutation.error && !open && <FormError message={handoverErrorMessage(mutation.error)} />}
      <div className="pt-2 border-t border-slate-200">
        <div className="flex flex-wrap gap-3">
          <button type="button" className={`${successButton} w-full sm:w-auto`} onClick={() => setOpen(true)} disabled={!approved || mutation.isPending}>
            Manual handover (no QR)
          </button>
          <button type="button" className={`${dangerButton} w-full sm:w-auto`} onClick={() => setReleasing(true)} disabled={!approved || release.isPending}>
            Not collected: release item
          </button>
        </div>
      </div>
      <ConfirmDialog
        open={releasing}
        title="Release this item?"
        confirmLabel="Release item"
        tone="danger"
        busy={release.isPending}
        onConfirm={() => release.mutate()}
        onCancel={() => {
          setReleasing(false);
          release.reset();
        }}
      >
        <p>
          The approval for {approved ? personName(approved.claimant) : 'the claimant'} is withdrawn and “{item.title}” returns to the catalog so it can be
          claimed again. The student is notified. Other students whose claims were rejected must submit a new claim.
        </p>
        <div>
          <label htmlFor={`${id}-release-note`} className={labelClass}>
            Note (optional, staff only)
          </label>
          <textarea id={`${id}-release-note`} rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className={fieldClass} />
        </div>
        <FormError error={release.error} />
      </ConfirmDialog>
      <ConfirmDialog
        open={open}
        title="Manual handover"
        confirmLabel="Item handed over"
        busy={mutation.isPending}
        confirmDisabled={!idChecked || !reason.trim()}
        onConfirm={() => mutation.mutate()}
        onCancel={() => {
          setOpen(false);
          mutation.reset();
        }}
      >
        <p>
          Use this only when the pickup QR code cannot be scanned. “{item.title}” becomes resolved and the claim is closed. Your name, the time and your reason
          are recorded.
        </p>
        <label className="flex items-start gap-3 rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-800">
          <input type="checkbox" checked={idChecked} onChange={(e) => setIdChecked(e.target.checked)} className="mt-0.5 h-4 w-4" />
          <span>
            I checked the <strong>physical student ID</strong> of {approved ? personName(approved.claimant) : 'the claimant'} and it matches the claim.
          </span>
        </label>
        <div>
          <label htmlFor={`${id}-reason`} className={labelClass}>
            Reason for manual handover (required, staff only)
          </label>
          <textarea
            id={`${id}-reason`}
            rows={2}
            maxLength={2000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="For example: the student's phone is broken and the QR code cannot be opened"
            className={fieldClass}
          />
        </div>
        <FormError message={handoverErrorMessage(mutation.error)} />
      </ConfirmDialog>
    </li>
  );
}

function QrStatus({ claim }) {
  const query = useHandover(claim.id);
  const state = query.data?.state;
  const label = {
    not_sent: 'Pickup QR not sent yet',
    active: `Pickup QR sent, valid until ${query.data?.expires_at ? formatTimestamp(query.data.expires_at) : ''}`,
    expired: 'Pickup QR expired',
    revoked: 'Pickup QR replaced',
    inactive: 'Pickup QR inactive',
    redeemed: 'Pickup QR used',
  }[state];
  if (query.isPending || !label) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
      <p className="text-sm text-slate-700">{label}</p>
      {state !== 'redeemed' && <SendPickupQrButton claimId={claim.id} resend={state !== 'not_sent'} />}
    </div>
  );
}
