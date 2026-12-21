import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getPickupPinStatus, issuePickupPin } from '../../api/services/pickupPinService';
import { queryKeys } from '../../api/queryKeys';
import { NETWORK_ERROR_STATUS } from '../../api/errors';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import FormError from '../../components/ui/FormError';
import StatusBadge from '../../components/ui/StatusBadge';
import { cardPadded, eyebrow, primaryButton, secondaryButton } from '../../components/ui/styles';
import { CLAIM_STATUS } from '../../constants/enums';
import { formatTimestamp } from '../items/format';

const STATE_BADGE = {
  not_issued: { tone: 'amber', label: 'No PIN yet' },
  active: { tone: 'green', label: 'PIN ready' },
  locked: { tone: 'red', label: 'Temporarily locked' },
  expired: { tone: 'red', label: 'PIN expired' },
  redeemed: { tone: 'blue', label: 'Handed over' },
  unavailable: { tone: 'gray', label: 'Not available' },
};

const groupPin = (pin) => `${pin.slice(0, 3)} ${pin.slice(3)}`;
const sameInstant = (a, b) => Boolean(a && b) && new Date(a).getTime() === new Date(b).getTime();
const RECHECK_MS = 15_000;

/**
 * Student view of the pickup PIN.
 *
 * The PIN exists only in this component's state: it is never put in the query or mutation cache, and the status
 * endpoint cannot return it. The PIN on screen is trusted only while the server's `issued_at` still matches the
 * one it was issued with; otherwise another request (a second tab, a retry) replaced it and it no longer works.
 */
export default function PickupPinCard({ claimId, claimStatus = CLAIM_STATUS.APPROVED }) {
  const queryClient = useQueryClient();
  const [confirmNew, setConfirmNew] = useState(false);
  const [shown, setShown] = useState(null); // { pin, issuedAt, replaced }
  const [uncertain, setUncertain] = useState(false);
  const closed = claimStatus === CLAIM_STATUS.CLOSED;

  const query = useQuery({
    queryKey: queryKeys.pin.claim(claimId),
    queryFn: ({ signal }) => getPickupPinStatus(claimId, { signal }),
    refetchInterval: shown ? RECHECK_MS : false,
  });

  const issue = useMutation({
    gcTime: 0,
    // The PIN goes straight into component state. The value returned (and so cached) has it removed.
    mutationFn: async () => {
      const { pin, replaced_previous: replaced, ...status } = await issuePickupPin(claimId);
      setShown({ pin, issuedAt: status.issued_at, replaced });
      return status;
    },
    onSuccess: (status) => {
      queryClient.setQueryData(queryKeys.pin.claim(claimId), status);
      setUncertain(false);
      setConfirmNew(false);
    },
    onError: (error) => {
      // If no response arrived the PIN may or may not have been replaced. Stop presenting the one on screen as valid.
      if (error?.status === NETWORK_ERROR_STATUS) {
        setShown(null);
        setUncertain(true);
        setConfirmNew(false);
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.pin.claim(claimId) });
    },
  });

  const status = query.data;
  if (closed && status && status.state !== 'redeemed') return null;
  const badge = status && STATE_BADGE[status.state];
  const pinIsCurrent = Boolean(shown && status && ['active', 'locked'].includes(status.state) && sameInstant(shown.issuedAt, status.issued_at));
  const pinWasReplaced = Boolean(shown && status && !pinIsCurrent && !issue.isPending && ['active', 'locked'].includes(status.state));

  return (
    <section className={`${cardPadded} space-y-4`} aria-labelledby="pin-heading">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className={eyebrow}>Pickup</span>
          <h2 id="pin-heading" className="mt-1 text-lg font-bold text-slate-900">
            Pickup PIN
          </h2>
        </div>
        {badge && <StatusBadge tone={badge.tone} label={badge.label} />}
      </div>

      {query.isPending ? (
        <LoadingState label="Loading pickup PIN..." />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <>
          {pinIsCurrent && (
            <div className="rounded-xl border-2 border-emerald-300 bg-emerald-50 p-4 text-center print:hidden">
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-900">Your pickup PIN</p>
              <p data-testid="pickup-pin" aria-label={`Pickup PIN ${shown.pin.split('').join(' ')}`} className="mt-1 font-mono text-4xl font-extrabold tracking-[0.3em] text-slate-900">
                {groupPin(shown.pin)}
              </p>
              <p className="mt-2 text-sm font-medium text-emerald-900">Write it down now. For your security it is shown only once and cannot be looked up later.</p>
              {shown.replaced && <p className="mt-1 text-sm font-semibold text-emerald-900">Your previous PIN no longer works.</p>}
            </div>
          )}

          {pinWasReplaced && (
            <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
              A newer PIN was generated for this claim, for example in another tab or window, so the PIN shown earlier no longer works. That newer PIN is not
              shown here. Generate a new one if you do not have it.
            </p>
          )}

          {uncertain && (
            <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
              We could not confirm whether a new PIN was created, because the connection dropped. Any PIN you saw before may no longer work. Generate a new PIN
              to be sure.
            </p>
          )}

          <StateMessage status={status} pinIsCurrent={pinIsCurrent} />

          {status.state === 'active' && status.attempts_remaining < status.max_attempts && (
            <p className="text-sm text-amber-800">
              Staff entered an incorrect PIN. {status.attempts_remaining} attempt{status.attempts_remaining === 1 ? '' : 's'} left before a 30 second pause.
            </p>
          )}

          {(status.state === 'not_issued' || status.state === 'expired') && (
            <button type="button" className={primaryButton} onClick={() => issue.mutate()} disabled={issue.isPending}>
              {issue.isPending ? 'Generating...' : status.state === 'expired' ? 'Generate a new PIN' : 'Show my pickup PIN'}
            </button>
          )}
          {(status.state === 'active' || status.state === 'locked') && (
            <button type="button" className={secondaryButton} onClick={() => setConfirmNew(true)} disabled={issue.isPending}>
              I lost my PIN: generate a new one
            </button>
          )}
          {!confirmNew && issue.error?.status !== NETWORK_ERROR_STATUS && <FormError error={issue.error} />}

          {!['unavailable', 'redeemed'].includes(status.state) && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
              <p className="font-semibold text-slate-900">How pickup works</p>
              <ol className="mt-1.5 list-decimal pl-5 space-y-1 text-xs sm:text-sm">
                <li>Go to the Campus Security / Lost &amp; Found Desk with your valid Student ID.</li>
                <li>Tell staff your name, then read out your 6-digit PIN. Do not send it to anyone else.</li>
                <li>Staff enter the PIN. The item is released once it is accepted. Each PIN works once.</li>
              </ol>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmNew}
        title="Generate a new PIN?"
        confirmLabel="Generate new PIN"
        busy={issue.isPending}
        onConfirm={() => issue.mutate()}
        onCancel={() => {
          setConfirmNew(false);
          issue.reset();
        }}
      >
        <p>Your current PIN stops working immediately. The new PIN is shown once. If verification is paused, the pause stays in effect.</p>
        <FormError error={issue.error?.status === NETWORK_ERROR_STATUS ? null : issue.error} />
      </ConfirmDialog>
    </section>
  );
}

function StateMessage({ status, pinIsCurrent }) {
  switch (status.state) {
    case 'not_issued':
      return <p className="text-sm text-slate-700">Generate your PIN when you are ready to collect the item. Staff need it to hand the item over.</p>;
    case 'active':
      return (
        <p className="text-sm text-slate-700">
          {pinIsCurrent ? 'Bring this PIN to the desk. ' : `A PIN was generated on ${formatTimestamp(status.issued_at)} and cannot be shown again. `}
          Valid until {formatTimestamp(status.expires_at)}.
        </p>
      );
    case 'locked':
      return (
        <p className="text-sm text-rose-800">
          Too many incorrect PINs were entered, so verification is paused until {formatTimestamp(status.locked_until)} (about 30 seconds).{' '}
          {pinIsCurrent ? 'This PIN will work once the pause ends.' : 'Ask staff to try again after the pause.'}
        </p>
      );
    case 'expired':
      return <p className="text-sm text-rose-800">Your PIN expired on {formatTimestamp(status.expires_at)}. Generate a new one.</p>;
    case 'redeemed':
      return <p className="text-sm font-semibold text-emerald-800">Item handed over on {formatTimestamp(status.redeemed_at)}. This PIN can no longer be used.</p>;
    default:
      return <p className="text-sm text-slate-700">A pickup PIN is available while your claim is approved and the item awaits pickup.</p>;
  }
}
