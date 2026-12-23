import React, { useId, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getItem } from '../../api/services/itemsService';
import { listItemClaims, reviewClaim } from '../../api/services/claimsService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { CLAIM_STATUS, ITEM_STATUS, REVIEW_DECISION } from '../../constants/enums';
import { categoryLabel } from '../../constants/catalog';
import { ADMIN_TAB, adminItemPath, adminTabPath, claimDetailPath } from '../../routes/paths';
import EmptyState from '../../components/feedback/EmptyState';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import FormError from '../../components/ui/FormError';
import Notice from '../../components/ui/Notice';
import { cardPadded, dangerButton, fieldClass, labelClass, linkClass, successButton } from '../../components/ui/styles';
import ClaimStatusBadge from '../claims/ClaimStatusBadge';
import { personName } from '../home/displayName';
import StudentIdBadge from './StudentIdBadge';
import ItemStatusBadge from '../items/ItemStatusBadge';
import { formatCalendarDate, formatTimestamp } from '../items/format';

const invalidateAfterReview = (queryClient) =>
  invalidateKeys(queryClient, queryKeys.claims.all, queryKeys.items.all, queryKeys.users.all, queryKeys.handover.all);

export default function AdminItemClaimsPage() {
  const { itemId } = useParams();
  const [outcome, setOutcome] = useState(null);

  const itemQuery = useQuery({
    queryKey: queryKeys.items.detail(itemId),
    queryFn: ({ signal }) => getItem(itemId, { signal }),
  });
  const claimsQuery = useQuery({
    queryKey: queryKeys.claims.forItem(itemId),
    queryFn: ({ signal }) => listItemClaims(itemId, { signal }),
  });

  const backLink = (
    <Link to={adminTabPath(ADMIN_TAB.CLAIMS)} className={linkClass}>
      <span aria-hidden="true">←</span> Back to claims review
    </Link>
  );

  if (itemQuery.isPending || claimsQuery.isPending) return <LoadingState label="Loading claims..." />;
  const error = itemQuery.error || claimsQuery.error;
  if (error) {
    return (
      <div className="space-y-4">
        {backLink}
        <ErrorState
          error={error}
          onRetry={() => {
            itemQuery.refetch();
            claimsQuery.refetch();
          }}
        />
      </div>
    );
  }

  const item = itemQuery.data;
  const claims = claimsQuery.data;
  const pending = claims.filter((c) => c.claim_status === CLAIM_STATUS.PENDING_REVIEW);
  const others = claims.filter((c) => c.claim_status !== CLAIM_STATUS.PENDING_REVIEW);

  return (
    <div className="space-y-6">
      {backLink}
      <header className={`${cardPadded} flex flex-wrap items-start justify-between gap-4`}>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-blue-700">{categoryLabel(item.category)}</span>
            <ItemStatusBadge status={item.item_status} />
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{item.title}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {item.location_found_or_lost || 'Location not recorded'}
            {item.found_date && ` · Found ${formatCalendarDate(item.found_date)}`}
          </p>
          {item.description && <p className="mt-2 text-sm text-slate-700 max-w-2xl">{item.description}</p>}
        </div>
        <Link to={adminItemPath(item.id)} className={linkClass}>
          Manage item
        </Link>
      </header>

      {outcome && (
        <Notice tone={outcome.tone} onDismiss={() => setOutcome(null)}>
          {outcome.text}{' '}
          {outcome.handover && (
            <Link to={adminTabPath(ADMIN_TAB.HANDOVER)} className="font-semibold underline">
              Go to handover
            </Link>
          )}
        </Notice>
      )}

      <section aria-labelledby="pending-claims-heading" className="space-y-3">
        <h2 id="pending-claims-heading" className="text-lg font-bold text-slate-900">
          Pending claims ({pending.length})
        </h2>
        {pending.length === 0 ? (
          <EmptyState
            title="No pending claims"
            message={item.item_status === ITEM_STATUS.ACTIVE ? 'New claims on this item will appear here.' : `This item is ${item.item_status}.`}
          />
        ) : (
          <>
            {pending.length > 1 && (
              <p className="text-sm text-slate-600">
                {pending.length} students claim this item. Compare the details; approving one rejects the others automatically.
              </p>
            )}
            <ul className={`grid gap-4 ${pending.length > 1 ? 'md:grid-cols-2 xl:grid-cols-3' : ''}`}>
              {pending.map((claim) => (
                <ClaimReviewCard key={claim.id} claim={claim} competitors={pending.length - 1} itemActive={item.item_status === ITEM_STATUS.ACTIVE} onOutcome={setOutcome} />
              ))}
            </ul>
          </>
        )}
      </section>

      {others.length > 0 && (
        <section aria-labelledby="other-claims-heading" className={`${cardPadded} space-y-3`}>
          <h2 id="other-claims-heading" className="text-base font-semibold text-slate-900">
            Earlier claims
          </h2>
          <ul className="divide-y divide-slate-100">
            {others.map((claim) => (
              <li key={claim.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">{personName(claim.claimant)}</p>
                  <p className="text-xs text-slate-500">
                    Submitted {formatTimestamp(claim.submitted_at)}
                    {claim.review_note && ` · Note: ${claim.review_note}`}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <ClaimStatusBadge status={claim.claim_status} />
                  <Link to={claimDetailPath(claim.id)} className={linkClass}>
                    Open
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ClaimReviewCard({ claim, competitors, itemActive, onOutcome }) {
  const id = useId();
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(null);
  const name = personName(claim.claimant);

  const mutation = useMutation({
    mutationFn: (decision) => reviewClaim(claim.id, { decision, reviewNote: note.trim() || undefined }),
    onSuccess: (result, decision) => {
      setConfirming(null);
      invalidateAfterReview(queryClient);
      if (decision === REVIEW_DECISION.APPROVED) {
        const n = result.auto_rejected_claim_ids.length;
        onOutcome({
          tone: 'success',
          handover: true,
          text: `Approved ${name}'s claim. The item is now claimed${n ? ` and ${n} competing claim${n === 1 ? ' was' : 's were'} rejected` : ''}. Pickup reference: ${result.claim.pickup_reference}.`,
        });
      } else {
        onOutcome({ tone: 'warning', text: `Rejected ${name}'s claim.` });
      }
    },
    onError: (error) => {
      setConfirming(null);
      if (error?.status === 409) {
        invalidateAfterReview(queryClient);
        onOutcome({ tone: 'warning', text: `${error.message} The list has been refreshed.` });
      }
    },
  });

  return (
    <li className={`${cardPadded} flex flex-col gap-4`} aria-labelledby={`${id}-name`}>
      <div>
        <p id={`${id}-name`} className="text-base font-semibold text-slate-900">
          {name}
        </p>
        <p className="text-xs text-slate-500 break-all">
          {claim.claimant?.email}
          {claim.claimant?.student_id && ` · ID ${claim.claimant.student_id}`}
        </p>
        <p className="mt-1 text-xs text-slate-500">Submitted {formatTimestamp(claim.submitted_at)}</p>
        <div className="mt-2">
          <StudentIdBadge person={claim.claimant} />
        </div>
      </div>
      <blockquote className="text-sm leading-relaxed text-slate-700 whitespace-pre-line border-l-4 border-slate-200 pl-3">{claim.claim_message}</blockquote>
      <Link to={claimDetailPath(claim.id)} className={linkClass}>
        Open claim and messages
      </Link>
      <div className="mt-auto space-y-3 border-t border-slate-100 pt-4">
        <div>
          <label htmlFor={`${id}-note`} className={labelClass}>
            Review note (optional, staff only)
          </label>
          <textarea id={`${id}-note`} rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className={fieldClass} disabled={mutation.isPending} />
        </div>
        {mutation.error?.status !== 409 && <FormError error={mutation.error} />}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={successButton} disabled={mutation.isPending || !itemActive} onClick={() => setConfirming(REVIEW_DECISION.APPROVED)}>
            Approve
          </button>
          <button type="button" className={dangerButton} disabled={mutation.isPending} onClick={() => setConfirming(REVIEW_DECISION.REJECTED)}>
            Reject
          </button>
        </div>
      </div>
      <ConfirmDialog
        open={Boolean(confirming)}
        title={confirming === REVIEW_DECISION.APPROVED ? `Approve ${name}'s claim?` : `Reject ${name}'s claim?`}
        confirmLabel={confirming === REVIEW_DECISION.APPROVED ? 'Approve claim' : 'Reject claim'}
        tone={confirming === REVIEW_DECISION.APPROVED ? 'primary' : 'danger'}
        busy={mutation.isPending}
        onConfirm={() => mutation.mutate(confirming)}
        onCancel={() => setConfirming(null)}
      >
        {confirming === REVIEW_DECISION.APPROVED ? (
          <>
            <p>The item becomes claimed and is removed from the student catalog. {name} gets a pickup reference.</p>
            {competitors > 0 && (
              <p className="font-semibold text-amber-800">
                {competitors} other pending claim{competitors === 1 ? '' : 's'} on this item will be rejected automatically.
              </p>
            )}
          </>
        ) : (
          <p>The student is told the claim was not approved. Your review note is not shown to them.</p>
        )}
      </ConfirmDialog>
    </li>
  );
}
