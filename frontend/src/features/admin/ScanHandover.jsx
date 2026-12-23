import React, { Suspense, lazy, useId, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { confirmHandover, scanHandover } from '../../api/services/handoverService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { categoryLabel } from '../../constants/catalog';
import LoadingState from '../../components/feedback/LoadingState';
import FormError from '../../components/ui/FormError';
import Notice from '../../components/ui/Notice';
import { cardPadded, fieldClass, labelClass, linkClass, primaryButton, secondaryButton, successButton } from '../../components/ui/styles';
import ClaimStatusBadge from '../claims/ClaimStatusBadge';
import { handoverErrorMessage } from '../claims/handoverErrors';
import { claimDetailPath } from '../../routes/paths';
import { personName } from '../home/displayName';
import { formatTimestamp } from '../items/format';
import { Link } from 'react-router-dom';

const QrCameraScanner = lazy(() => import('./QrCameraScanner'));

const cameraAvailable = () => typeof window !== 'undefined' && window.isSecureContext !== false && Boolean(navigator.mediaDevices?.getUserMedia);

/**
 * Scan the student's pickup QR (handheld scanner or camera), review the claim it belongs to, check the student's
 * physical ID and only then confirm. Scanning on its own never releases the item. The scanned code is kept in memory
 * only: it is not shown, not put in the URL and not logged.
 */
export default function ScanHandover({ onDone }) {
  const id = useId();
  const queryClient = useQueryClient();
  const inputRef = useRef(null);
  const [typed, setTyped] = useState('');
  const [review, setReview] = useState(null); // { token, result }
  const [idChecked, setIdChecked] = useState(false);
  const [camera, setCamera] = useState(false);
  const [cameraError, setCameraError] = useState(null);

  const reset = () => {
    setReview(null);
    setIdChecked(false);
    setTyped('');
    lookup.reset();
    confirm.reset();
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };

  const lookup = useMutation({
    mutationFn: (token) => scanHandover(token),
    onSuccess: (result, token) => {
      setReview({ token, result });
      setIdChecked(false);
      setTyped('');
      setCamera(false);
    },
  });

  const confirm = useMutation({
    mutationFn: () => confirmHandover(review.result.claim_id, { token: review.token, idVerified: idChecked }),
    onSuccess: () => {
      invalidateKeys(queryClient, queryKeys.items.all, queryKeys.claims.all, queryKeys.users.all, queryKeys.handover.all, queryKeys.messages.all);
      onDone(review.result.item.title);
      setReview(null);
      setIdChecked(false);
      confirm.reset();
    },
    onError: (error) => {
      // A used, replaced or expired code: drop the review so staff cannot keep working on a dead code.
      if ([400, 409, 410].includes(error?.status)) invalidateKeys(queryClient, queryKeys.items.all, queryKeys.claims.all, queryKeys.handover.all);
    },
  });

  const submit = (event) => {
    event.preventDefault();
    const token = typed.trim();
    if (token && !lookup.isPending) lookup.mutate(token);
  };

  const result = review?.result;

  return (
    <section className={`${cardPadded} space-y-4`} aria-labelledby={`${id}-heading`}>
      <div>
        <h2 id={`${id}-heading`} className="text-lg font-bold text-slate-900">
          Scan pickup QR code
        </h2>
        <p className="mt-0.5 text-sm text-slate-600">
          Scan the code on the student's phone with a handheld scanner or the camera. You will review the claim and check the student's ID before anything is
          released.
        </p>
      </div>

      {!review && (
        <>
          <form onSubmit={submit} className="space-y-2">
            <label htmlFor={`${id}-code`} className={labelClass}>
              QR code
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                ref={inputRef}
                id={`${id}-code`}
                type="text"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                // eslint-disable-next-line jsx-a11y/no-autofocus -- a handheld scanner types into the focused field
                autoFocus
                placeholder="Scan with a handheld scanner, or paste the code"
                className={`${fieldClass} font-mono`}
                aria-describedby={`${id}-hint`}
              />
              <button type="submit" className={primaryButton} disabled={!typed.trim() || lookup.isPending}>
                {lookup.isPending ? 'Looking up...' : 'Look up'}
              </button>
            </div>
            <p id={`${id}-hint`} className="text-xs text-slate-500">
              A USB or Bluetooth scanner types the code and presses Enter for you. Keep this field selected.
            </p>
          </form>

          <div className="space-y-2">
            {cameraAvailable() ? (
              <button
                type="button"
                className={secondaryButton}
                onClick={() => {
                  setCameraError(null);
                  setCamera((on) => !on);
                }}
                aria-pressed={camera}
              >
                {camera ? 'Turn camera off' : 'Scan with camera'}
              </button>
            ) : (
              <p className="text-xs text-slate-500">Camera scanning needs a secure (HTTPS) connection and a camera. Use a handheld scanner or paste the code.</p>
            )}
            {camera && (
              <Suspense fallback={<LoadingState label="Starting camera..." />}>
                <QrCameraScanner
                  onCode={(value) => !lookup.isPending && lookup.mutate(value)}
                  onError={() => setCameraError('The camera could not be started. Allow camera access in the browser, or use a handheld scanner.')}
                />
              </Suspense>
            )}
            {cameraError && <FormError message={cameraError} />}
          </div>
          <FormError message={handoverErrorMessage(lookup.error)} />
        </>
      )}

      {review && (
        <div className="space-y-4" aria-label="Review claim before handover">
          <Notice tone="info">The code is valid. Nothing has been released yet. Review the details, check the student's physical ID, then confirm.</Notice>
          <dl className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
            <Fact label="Item" value={result.item.title} sub={[categoryLabel(result.item.category), result.item.location_found_or_lost].filter(Boolean).join(' · ')} />
            <Fact
              label="Claimant"
              value={personName(result.claimant)}
              sub={result.claimant?.email}
            />
            <Fact label="Student ID on file" value={result.claimant?.student_id || 'Not on file'} sub={result.claimant?.student_id && (result.claimant.student_id_verified_at ? 'Card checked before' : 'Never checked against a card')} mono />
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Claim</dt>
              <dd className="mt-1">
                <ClaimStatusBadge status={result.claim_status} />
              </dd>
              <dd className="mt-1 text-xs text-slate-500">QR valid until {formatTimestamp(result.expires_at)}</dd>
            </div>
          </dl>
          <Link to={claimDetailPath(result.claim_id)} className={linkClass}>
            Open claim and messages
          </Link>

          <label className="flex items-start gap-3 rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-800">
            <input type="checkbox" checked={idChecked} onChange={(e) => setIdChecked(e.target.checked)} className="mt-0.5 h-4 w-4" />
            <span>
              I checked the student's <strong>physical ID</strong>. The name{result.claimant?.student_id ? ' and student ID' : ''} match the claimant shown above.
            </span>
          </label>
          <FormError message={handoverErrorMessage(confirm.error)} />
          <div className="flex flex-wrap gap-3">
            <button type="button" className={successButton} disabled={!idChecked || confirm.isPending} onClick={() => confirm.mutate()}>
              {confirm.isPending ? 'Confirming...' : 'Confirm handover'}
            </button>
            <button type="button" className={secondaryButton} onClick={reset} disabled={confirm.isPending}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function Fact({ label, value, sub, mono = false }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className={`mt-1 text-sm font-medium text-slate-900 ${mono ? 'font-mono' : ''}`}>{value}</dd>
      {sub && <dd className="text-xs text-slate-500 break-all">{sub}</dd>}
    </div>
  );
}
