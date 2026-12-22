import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getClaim } from '../../api/services/claimsService';
import { queryKeys } from '../../api/queryKeys';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { ITEM_STATUS } from '../../constants/enums';
import { ROUTES, adminItemPath, claimDetailPath, itemDetailPath } from '../../routes/paths';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import { cardPadded, linkClass, secondaryButton } from '../../components/ui/styles';
import ClaimMessagesThread from '../claims/ClaimMessagesThread';
import ClaimStatusBadge from '../claims/ClaimStatusBadge';
import { CLOSED_THREAD_STATUSES } from '../claims/claimRules';
import { SendPickupQrButton, useHandover } from '../claims/HandoverQrCard';
import { personName } from '../home/displayName';

/** The conversation for one claim, without the claim details. The thread is the same one shown on the claim page. */
export default function ClaimChatPage() {
  const { claimId } = useParams();
  const { isAdmin } = useCurrentUser();
  const query = useQuery({
    queryKey: queryKeys.claims.detail(claimId),
    queryFn: ({ signal }) => getClaim(claimId, { signal }),
  });

  const backLink = (
    <Link to={ROUTES.messages} className={linkClass}>
      <span aria-hidden="true">←</span> Back to messages
    </Link>
  );

  if (query.isPending) return <LoadingState label="Loading conversation..." />;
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
  const canSendQr = isAdmin && claim.claim_status === 'approved';
  // Students can open the listing only while the item is still listed; administrators can always manage it.
  const itemLink = isAdmin
    ? { to: adminItemPath(claim.item_id), label: 'Manage item' }
    : item?.item_status === ITEM_STATUS.ACTIVE
      ? { to: itemDetailPath(claim.item_id), label: 'View item' }
      : null;

  return (
    <div className="max-w-3xl space-y-4">
      {backLink}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900 truncate">{item?.title || 'Claimed item'}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <ClaimStatusBadge status={claim.claim_status} />
            <span>
              {isAdmin ? `Claimant: ${personName(claim.claimant)}` : 'Private conversation with Campus Security'}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {itemLink && (
            <Link to={itemLink.to} className={secondaryButton}>
              {itemLink.label}
            </Link>
          )}
          <Link to={claimDetailPath(claim.id)} className={secondaryButton}>
            View claim details
          </Link>
        </div>
      </header>

      {canSendQr && <SendQrBar claimId={claim.id} />}

      <section className={cardPadded} aria-label="Conversation">
        <ClaimMessagesThread claimId={claim.id} closed={CLOSED_THREAD_STATUSES.includes(claim.claim_status)} />
      </section>
    </div>
  );
}

/** Staff send the pickup QR from the conversation itself. */
function SendQrBar({ claimId }) {
  const handover = useHandover(claimId);
  const state = handover.data?.state;
  if (!handover.data || state === 'redeemed') return null;
  return (
    <div className={`${cardPadded} flex flex-wrap items-center justify-between gap-3`}>
      <p className="text-sm text-slate-700">
        {state === 'active' ? 'A pickup QR code is active for this claim.' : 'This claim is approved. Send the student their pickup QR code here.'}
      </p>
      <SendPickupQrButton claimId={claimId} resend={state !== 'not_sent'} />
    </div>
  );
}
