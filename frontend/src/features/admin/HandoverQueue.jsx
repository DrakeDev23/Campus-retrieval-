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
import { cardPadded, fieldClass, labelClass, linkClass, successButton } from '../../components/ui/styles';
import { personName } from '../home/displayName';
import Pagination from '../items/Pagination';
import { formatTimestamp } from '../items/format';

const PAGE_SIZE = 20;

export default function HandoverQueue() {
  const [page, setPage] = useState(1);
  const [done, setDone] = useState(null);
  const params = { status: ITEM_STATUS.CLAIMED, sort: 'updated_at', page, pageSize: PAGE_SIZE };
  const query = useQuery({
    queryKey: queryKeys.items.list(params),
    queryFn: ({ signal }) => listItems(params, { signal }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-4">
      {done && (
        <Notice tone="success" onDismiss={() => setDone(null)}>
          Handover of “{done}” confirmed. The item is resolved and the claim is closed.
        </Notice>
      )}
      {query.isPending ? (
        <LoadingState label="Loading items awaiting pickup..." />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : query.data.items.length === 0 ? (
        <EmptyState title="Nothing awaiting pickup" message="Items appear here after a claim is approved." />
      ) : (
        <>
          <p className="text-sm text-slate-600">
            Check the student's ID and compare the pickup reference on their card before confirming. The QR code is informational only.
          </p>
          <ul className="grid gap-4 md:grid-cols-2">
            {query.data.items.map((item) => (
              <HandoverCard key={item.id} item={item} onDone={setDone} />
            ))}
          </ul>
          <Pagination page={page} totalPages={Math.max(1, Math.ceil(query.data.total / PAGE_SIZE))} onPageChange={setPage} disabled={query.isPlaceholderData} />
        </>
      )}
    </div>
  );
}

function HandoverCard({ item, onDone }) {
  const id = useId();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const claimsQuery = useQuery({
    queryKey: queryKeys.claims.forItem(item.id),
    queryFn: ({ signal }) => listItemClaims(item.id, { signal }),
  });
  const approved = claimsQuery.data?.find((c) => c.claim_status === CLAIM_STATUS.APPROVED) || null;

  const mutation = useMutation({
    mutationFn: () => updateItemStatus(item.id, { itemStatus: ITEM_STATUS.RESOLVED, note: note.trim() || undefined }),
    onSuccess: () => {
      setOpen(false);
      invalidateKeys(queryClient, queryKeys.items.all, queryKeys.claims.all, queryKeys.users.all, queryKeys.qr.all);
      onDone(item.title);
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
      {mutation.error && !open && <FormError error={mutation.error} />}
      {/* Spatial separation: confirm action prominently placed below claimant info */}
      <div className="pt-2 border-t border-slate-200">
        <button type="button" className={`${successButton} w-full sm:w-auto`} onClick={() => setOpen(true)} disabled={!approved || mutation.isPending}>
          Confirm handover
        </button>
      </div>
      <ConfirmDialog
        open={open}
        title="Confirm handover?"
        confirmLabel="Item handed over"
        busy={mutation.isPending}
        onConfirm={() => mutation.mutate()}
        onCancel={() => {
          setOpen(false);
          mutation.reset();
        }}
      >
        <p>
          Confirm that {approved ? personName(approved.claimant) : 'the claimant'} showed a valid student ID and collected “{item.title}”. The item
          becomes resolved and the claim is closed.
        </p>
        <div>
          <label htmlFor={`${id}-note`} className={labelClass}>
            Note (optional, staff only)
          </label>
          <textarea id={`${id}-note`} rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className={fieldClass} />
        </div>
        <FormError error={mutation.error} />
      </ConfirmDialog>
    </li>
  );
}
