import React, { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getClaim, withdrawClaim } from '../../api/services/claimsService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { useFeatures } from '../../hooks/useFeatures';
import { CLAIM_STATUS, ITEM_STATUS } from '../../constants/enums';
import { categoryLabel } from '../../constants/catalog';
import { ADMIN_TAB, ROUTES, adminItemClaimsPath, adminItemPath, adminTabPath, itemDetailPath } from '../../routes/paths';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import FormError from '../../components/ui/FormError';
import Notice from '../../components/ui/Notice';
import { cardPadded, dangerButton, eyebrow, linkClass } from '../../components/ui/styles';
import { personName } from '../home/displayName';
import { formatTimestamp } from '../items/format';
import ClaimMessagesThread from './ClaimMessagesThread';
import { CLOSED_THREAD_STATUSES } from './claimRules';
import ClaimStatusBadge, { CLAIM_STATUS_HELP } from './ClaimStatusBadge';
import ClaimTimeline from './ClaimTimeline';
import PickupPinCard from './PickupPinCard';
import HandoverQrCard from './HandoverQrCard';

export default function ClaimDetailPage() {
  const { claimId } = useParams();
  const location = useLocation();
  const { user, isAdmin } = useCurrentUser();
  const { pickupPin } = useFeatures();
  const [flash, setFlash] = useState(location.state?.flash || null);

  const query = useQuery({
    queryKey: queryKeys.claims.detail(claimId),
    queryFn: ({ signal }) => getClaim(claimId, { signal }),
  });

  const backLink = (
    <Link to={isAdmin ? adminTabPath(ADMIN_TAB.CLAIMS) : ROUTES.studentHome} className={linkClass}>
      <span aria-hidden="true">←</span> {isAdmin ? 'Back to claims review' : 'Back to my claims'}
    </Link>
  );

  if (query.isPending) return <LoadingState label="Loading claim..." />;
  if (query.isError) {
    return (
      <div className="space-y-4">
        {backLink}
        <ErrorState error={query.error} onRetry={query.refetch} />
      </div>
    );
  }

  const claim = query.data;
  const item = claim.item;
  const isClaimant = claim.claimant_user_id === user.id;
  const pending = claim.claim_status === CLAIM_STATUS.PENDING_REVIEW;
  const approved = claim.claim_status === CLAIM_STATUS.APPROVED;

  const facts = [
    ['Submitted', formatTimestamp(claim.submitted_at)],
    ['Reviewed', formatTimestamp(claim.reviewed_at)],
    ['Resolved', formatTimestamp(claim.resolved_at)],
  ].filter(([, v]) => v);

  return (
    <div className="space-y-6">
      {backLink}
      {flash && (
        <Notice tone="success" onDismiss={() => setFlash(null)}>
          {flash}
        </Notice>
      )}

      {approved && (isClaimant || isAdmin) && (
        <div className="bg-emerald-50 border-2 border-emerald-300 rounded-xl p-6 shadow-md">
          <div className="flex items-start gap-3">
            <svg className="w-7 h-7 text-emerald-700 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <div className="flex-1 min-w-0">
              <h2 className="text-xl font-extrabold text-emerald-900">Your claim has been approved!</h2>
              <p className="mt-1.5 text-sm font-medium text-emerald-800 leading-relaxed">
                {isClaimant 
                  ? 'Visit the Campus Security Desk with your Student ID to collect your item. Staff send your pickup QR code in the Messages below. Show it at the desk with your ID.'
                  : 'Item is awaiting pickup. Send the pickup QR code below, then scan it in the Handover tab and check the student ID.'}
              </p>
            </div>
          </div>
        </div>
      )}

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className={eyebrow}>Claim</span>
          <h1 className="mt-1 text-3xl font-extrabold text-slate-900 tracking-tight">{item?.title || 'Claimed item'}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <ClaimStatusBadge status={claim.claim_status} />
            {item && <span className="text-xs font-semibold text-slate-600">{categoryLabel(item.category)}</span>}
          </div>
        </div>
        {pending && isClaimant && <WithdrawClaim claim={claim} onDone={() => setFlash('Claim withdrawn.')} />}
      </header>

      {!isAdmin && !approved && (
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3">
          <p className="text-sm font-medium text-slate-700">{CLAIM_STATUS_HELP[claim.claim_status]}</p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
        <div className="space-y-6">
          {approved && (isClaimant || isAdmin) && <HandoverQrCard claim={claim} isClaimant={isClaimant} isAdmin={isAdmin} />}
          {pickupPin && isClaimant && (approved || claim.claim_status === CLAIM_STATUS.CLOSED) && <PickupPinCard claimId={claim.id} claimStatus={claim.claim_status} />}

          <section className={`${cardPadded} space-y-4`} aria-labelledby="claim-message-heading">
            <h2 id="claim-message-heading" className="text-lg font-bold text-slate-900">
              {isClaimant ? 'Your claim' : 'Claim message'}
            </h2>
            <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line border-l-4 border-slate-200 pl-4">{claim.claim_message}</p>
            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 border-t border-slate-200 pt-4">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs font-bold uppercase tracking-wide text-slate-600">{label}</dt>
                  <dd className="mt-1.5 text-sm font-semibold text-slate-900">{value}</dd>
                </div>
              ))}
              {item?.location_found_or_lost && (
                <div>
                  <dt className="text-xs font-bold uppercase tracking-wide text-slate-600">Found at</dt>
                  <dd className="mt-1.5 text-sm font-semibold text-slate-900">{item.location_found_or_lost}</dd>
                </div>
              )}
            </dl>
            {item && !isAdmin && item.item_status === ITEM_STATUS.ACTIVE && (
              <Link to={itemDetailPath(item.id)} className={linkClass}>
                View the item listing
              </Link>
            )}
          </section>

          {isAdmin && <AdminClaimFacts claim={claim} />}

          <section className={`${cardPadded} space-y-4`} aria-labelledby="claim-thread-heading">
            <div>
              <h2 id="claim-thread-heading" className="text-lg font-bold text-slate-900">
                Messages
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Private between {isClaimant ? 'you' : 'the claimant'} and Campus Security staff. New messages appear automatically.
              </p>
            </div>
            <ClaimMessagesThread claimId={claim.id} closed={CLOSED_THREAD_STATUSES.includes(claim.claim_status)} />
          </section>
        </div>

        <section className={`${cardPadded} space-y-4`} aria-labelledby="claim-history-heading">
          <h2 id="claim-history-heading" className="text-lg font-bold text-slate-900">
            Status history
          </h2>
          <ClaimTimeline claimId={claim.id} />
        </section>
      </div>
    </div>
  );
}

function AdminClaimFacts({ claim }) {
  const rows = [
    ['Claimant', personName(claim.claimant)],
    ['Email', claim.claimant?.email],
    ['Student ID', claim.claimant?.student_id ? `${claim.claimant.student_id} (${claim.claimant.student_id_verified_at ? 'verified' : 'not verified'})` : 'Not on file'],
    ['Review note', claim.review_note],
    ['Pickup reference', claim.pickup_reference],
  ].filter(([, v]) => v);
  return (
    <section className={`${cardPadded} space-y-4`} aria-labelledby="claim-admin-heading">
      <h2 id="claim-admin-heading" className="text-lg font-bold text-slate-900">
        Staff details
      </h2>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs font-bold uppercase tracking-wide text-slate-600">{label}</dt>
            <dd className={`mt-1.5 text-sm font-semibold text-slate-900 break-all ${label === 'Pickup reference' ? 'font-mono text-lg' : ''}`}>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col sm:flex-row flex-wrap gap-3 pt-2 border-t border-slate-200">
        {claim.claim_status === CLAIM_STATUS.PENDING_REVIEW && (
          <Link to={adminItemClaimsPath(claim.item_id)} className={linkClass}>
            Review competing claims for this item
          </Link>
        )}
        {claim.claim_status === CLAIM_STATUS.APPROVED && (
          <Link to={adminTabPath(ADMIN_TAB.HANDOVER)} className={linkClass}>
            Go to handover
          </Link>
        )}
        <Link to={adminItemPath(claim.item_id)} className={linkClass}>
          Manage item
        </Link>
      </div>
    </section>
  );
}

function WithdrawClaim({ claim, onDone }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({
    mutationFn: () => withdrawClaim(claim.id),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.claims.detail(claim.id), updated);
      invalidateKeys(queryClient, queryKeys.claims.all, queryKeys.users.all, queryKeys.items.all);
      setOpen(false);
      onDone();
    },
    onError: (error) => {
      if (error?.status === 409) invalidateKeys(queryClient, queryKeys.claims.all);
    },
  });
  return (
    <>
      <button type="button" className={dangerButton} onClick={() => setOpen(true)}>
        Withdraw claim
      </button>
      <ConfirmDialog
        open={open}
        title="Withdraw this claim?"
        confirmLabel="Withdraw"
        cancelLabel="Keep claim"
        tone="danger"
        busy={mutation.isPending}
        onConfirm={() => mutation.mutate()}
        onCancel={() => {
          setOpen(false);
          mutation.reset();
        }}
      >
        <p>Staff will stop reviewing your claim. You can submit a new claim later while the item is still listed.</p>
        <FormError error={mutation.error} />
      </ConfirmDialog>
    </>
  );
}
