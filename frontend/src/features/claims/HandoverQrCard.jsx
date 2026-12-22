import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getHandover, sendHandoverQr } from '../../api/services/handoverService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import FormError from '../../components/ui/FormError';
import { cardPadded, eyebrow, primaryButton, secondaryButton } from '../../components/ui/styles';
import { formatTimestamp } from '../items/format';
import { handoverErrorMessage } from './handoverErrors';

const POLL_MS = 15_000;

/** The claim's pickup QR status. Only the claimant's response carries the code itself. */
export function useHandover(claimId, enabled = true) {
  return useQuery({
    queryKey: queryKeys.handover.claim(claimId),
    queryFn: ({ signal }) => getHandover(claimId, { signal }),
    enabled,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
  });
}

const STATE_TEXT = {
  not_sent: 'Staff have not sent a pickup QR code yet.',
  expired: 'This QR code has expired.',
  revoked: 'This QR code was replaced by a newer one.',
  inactive: 'This QR code can no longer be used because the claim is not waiting for pickup.',
  redeemed: 'This QR code was used and the item was handed over.',
};

/** White tile with a quiet zone so the code scans from a phone screen, also in sunlight. */
export function QrImage({ token, label, size = 208 }) {
  return (
    <div className="inline-block rounded-xl border border-slate-200 bg-white p-3">
      <QRCodeSVG value={token} size={size} level="M" marginSize={2} title={label} />
    </div>
  );
}

export default function HandoverQrCard({ claim, isClaimant, isAdmin }) {
  const query = useHandover(claim.id);

  return (
    <section className={`${cardPadded} space-y-4`} aria-labelledby="handover-qr-heading">
      <div>
        <span className={eyebrow}>Pickup</span>
        <h2 id="handover-qr-heading" className="mt-1 text-lg font-bold text-slate-900">
          Pickup QR code
        </h2>
      </div>
      {query.isPending ? (
        <p className="text-sm text-slate-600">Loading...</p>
      ) : query.isError ? (
        <FormError error={query.error} />
      ) : isClaimant ? (
        <ClaimantView status={query.data} />
      ) : (
        <StaffView claim={claim} status={query.data} isAdmin={isAdmin} />
      )}
    </section>
  );
}

function ClaimantView({ status }) {
  if (status.state === 'active' && status.qr_token) {
    return (
      <div className="space-y-3">
        <QrImage token={status.qr_token} label="Your pickup QR code" />
        <p className="text-sm text-slate-700">
          Show this code to staff at the lost-and-found desk <strong>together with your student ID</strong>. Staff scan it, check your ID and then hand over
          the item.
        </p>
        <p className="text-xs text-slate-500">Valid until {formatTimestamp(status.expires_at)}. Keep it private: anyone who sees it cannot collect the item without your ID.</p>
      </div>
    );
  }
  return (
    <div className="space-y-2" role="status">
      <p className="text-sm text-slate-700">{STATE_TEXT[status.state] || STATE_TEXT.not_sent}</p>
      {['not_sent', 'expired', 'revoked'].includes(status.state) && (
        <p className="text-xs text-slate-500">Staff send your QR code in the Messages thread of this claim. You will be notified.</p>
      )}
    </div>
  );
}

function StaffView({ claim, status, isAdmin }) {
  const sent = status.state !== 'not_sent';
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-700">
        {status.state === 'active'
          ? `A QR code was sent to the claimant and is valid until ${formatTimestamp(status.expires_at)}.`
          : STATE_TEXT[status.state] || STATE_TEXT.not_sent}
      </p>
      {isAdmin && claim.claim_status === 'approved' && status.state !== 'redeemed' && <SendPickupQrButton claimId={claim.id} resend={sent} />}
    </div>
  );
}

/** Sends (or re-sends) the pickup QR through the claim's Messages thread. Re-sending revokes the previous code. */
export function SendPickupQrButton({ claimId, resend = false, className = '' }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const mutation = useMutation({
    mutationFn: () => sendHandoverQr(claimId),
    onSuccess: () => {
      setConfirming(false);
      invalidateKeys(queryClient, queryKeys.handover.all, queryKeys.messages.all, queryKeys.conversations.all, queryKeys.notifications);
    },
    onError: () => invalidateKeys(queryClient, queryKeys.handover.all, queryKeys.claims.all),
  });
  const run = () => (resend ? setConfirming(true) : mutation.mutate());
  return (
    <div className={className}>
      <button type="button" className={resend ? secondaryButton : primaryButton} onClick={run} disabled={mutation.isPending}>
        {mutation.isPending ? 'Sending...' : resend ? 'Send a new QR code' : 'Send pickup QR code'}
      </button>
      {mutation.isSuccess && !confirming && (
        <p className="mt-2 text-xs font-semibold text-emerald-800" role="status">
          QR code sent in the claim messages.
        </p>
      )}
      {!confirming && <FormError message={handoverErrorMessage(mutation.error)} />}
      <ConfirmDialog
        open={confirming}
        title="Send a new QR code?"
        confirmLabel="Send new code"
        busy={mutation.isPending}
        onConfirm={() => mutation.mutate()}
        onCancel={() => {
          setConfirming(false);
          mutation.reset();
        }}
      >
        <p>The previous QR code stops working immediately. The student receives the new one in the claim messages and is valid for 72 hours.</p>
        <FormError message={handoverErrorMessage(mutation.error)} />
      </ConfirmDialog>
    </div>
  );
}
