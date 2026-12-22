import React, { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getPickupPinStatus, verifyPickupPin } from '../../api/services/pickupPinService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import FormError from '../../components/ui/FormError';
import { fieldClass, labelClass, primaryButton } from '../../components/ui/styles';

function useSecondsUntil(isoTime) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!isoTime) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [isoTime]);
  if (!isoTime) return 0;
  return Math.max(0, Math.ceil((new Date(isoTime).getTime() - now) / 1000));
}

/**
 * Administrator PIN entry for one approved claim. The browser only checks the format; the backend
 * decides validity, counts attempts and enforces the 30 second lockout.
 */
export default function VerifyPinForm({ claimId, onVerified }) {
  const id = useId();
  const queryClient = useQueryClient();
  const [pin, setPin] = useState('');
  const [lockedUntil, setLockedUntil] = useState(null);
  const status = useQuery({
    queryKey: queryKeys.pin.claim(claimId),
    queryFn: ({ signal }) => getPickupPinStatus(claimId, { signal }),
    // While the student has no usable PIN (or verification is paused) keep checking, so the hint below never goes stale.
    refetchInterval: (q) => (['not_issued', 'expired', 'locked'].includes(q.state.data?.state) ? 5000 : false),
  });
  const mutation = useMutation({
    mutationFn: () => verifyPickupPin(claimId, pin),
    onSuccess: () => {
      setPin('');
      invalidateKeys(queryClient, queryKeys.items.all, queryKeys.claims.all, queryKeys.users.all, queryKeys.handover.all, queryKeys.pin.all);
      onVerified();
    },
    onError: (error) => {
      setPin('');
      const details = error?.details || {};
      if (error?.status === 429 && details.reason === 'locked') setLockedUntil(details.locked_until);
      invalidateKeys(queryClient, queryKeys.pin.claim(claimId));
      if (error?.status === 409) invalidateKeys(queryClient, queryKeys.items.all, queryKeys.claims.all);
    },
  });

  const serverLock = status.data?.state === 'locked' ? status.data.locked_until : null;
  const secondsLeft = useSecondsUntil(lockedUntil && new Date(lockedUntil) > new Date() ? lockedUntil : serverLock);
  const locked = secondsLeft > 0;
  const wasLocked = useRef(false);
  useEffect(() => {
    // Lockout just ended: refresh the server state instead of trusting what was fetched before it.
    if (wasLocked.current && !locked) queryClient.invalidateQueries({ queryKey: queryKeys.pin.claim(claimId) });
    wasLocked.current = locked;
  }, [locked, queryClient, claimId]);
  const valid = /^[0-9]{6}$/.test(pin.replace(/[\s-]/g, ''));
  const busy = mutation.isPending;

  const error = mutation.error;
  const details = error?.details || {};
  let feedback = null;
  if (locked) {
    feedback = (
      <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800">
        Too many incorrect PINs. Locked for {secondsLeft} more second{secondsLeft === 1 ? '' : 's'}.
      </p>
    );
  } else if (error?.status === 400 && details.reason === 'invalid_pin') {
    feedback = (
      <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
        Incorrect PIN. {details.attempts_remaining} attempt{details.attempts_remaining === 1 ? '' : 's'} left before a 30 second lockout.
      </p>
    );
  } else if (error) {
    feedback = <FormError error={error} />;
  }

  const notReady = status.data && ['not_issued', 'expired'].includes(status.data.state);
  const submit = (event) => {
    event.preventDefault();
    if (!valid || busy || locked) return;
    mutation.mutate();
  };

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div>
        <label htmlFor={`${id}-pin`} className={labelClass}>
          Student's pickup PIN
        </label>
        <div className="flex flex-wrap gap-3">
          <input
            id={`${id}-pin`}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={7}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/[^0-9\s-]/g, ''))}
            disabled={busy || locked}
            aria-describedby={`${id}-hint`}
            className={`${fieldClass} sm:max-w-[12rem] font-mono tracking-widest`}
          />
          <button type="submit" className={primaryButton} disabled={!valid || busy || locked}>
            {busy ? 'Verifying...' : 'Verify PIN and hand over'}
          </button>
        </div>
        <p id={`${id}-hint`} className="mt-1 text-xs text-slate-600">
          {notReady
            ? status.data.state === 'expired'
              ? 'The student’s PIN expired. They must generate a new one.'
              : 'The student has not generated a PIN yet.'
            : 'Check the student’s ID first. A correct PIN closes the claim and resolves the item.'}
        </p>
      </div>
      {feedback}
    </form>
  );
}
