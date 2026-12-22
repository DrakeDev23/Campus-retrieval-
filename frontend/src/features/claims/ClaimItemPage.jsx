import React, { useId, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getItem } from '../../api/services/itemsService';
import { createClaim } from '../../api/services/claimsService';
import { listMyClaims } from '../../api/services/usersService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { PAGINATION } from '../../constants/enums';
import { categoryLabel } from '../../constants/catalog';
import { ROUTES, claimDetailPath, itemDetailPath } from '../../routes/paths';
import EmptyState from '../../components/feedback/EmptyState';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import FormError from '../../components/ui/FormError';
import { fieldErrorsFrom } from '../../components/ui/formErrors';
import { cardPadded, fieldClass, labelClass, linkClass, primaryButton, secondaryButton } from '../../components/ui/styles';
import { formatCalendarDate } from '../items/format';
import { ACTIVE_CLAIM_STATUSES, CLAIM_MESSAGE_MAX, CLAIM_MESSAGE_MIN } from './claimRules';
import { useActiveClaim } from './useActiveClaim';

async function findActiveClaim(itemId) {
  const page = await listMyClaims({ pageSize: PAGINATION.MAX_PAGE_SIZE });
  return page.items.find((c) => c.item_id === itemId && ACTIVE_CLAIM_STATUSES.includes(c.claim_status)) || null;
}

export default function ClaimItemPage() {
  const { itemId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const id = useId();
  const [message, setMessage] = useState('');
  const [localError, setLocalError] = useState(null);
  const [existingClaim, setExistingClaim] = useState(null);

  const itemQuery = useQuery({
    queryKey: queryKeys.items.detail(itemId),
    queryFn: ({ signal }) => getItem(itemId, { signal }),
  });
  const activeClaim = useActiveClaim(itemId, true);

  const mutation = useMutation({
    mutationFn: () => createClaim({ itemId, claimMessage: message.trim() }),
    onSuccess: async (claim) => {
      await invalidateKeys(queryClient, queryKeys.claims.all, queryKeys.users.all, queryKeys.items.all);
      navigate(claimDetailPath(claim.id), {
        state: { flash: 'Claim submitted. Staff will review it and may message you here for more details.' },
      });
    },
    onError: async (error) => {
      if (error?.status === 409) {
        try {
          setExistingClaim(await findActiveClaim(itemId));
        } catch {
          setExistingClaim(null);
        }
      }
      if (error?.status === 404) queryClient.invalidateQueries({ queryKey: queryKeys.items.all });
    },
  });

  const backLink = (
    <Link to={itemDetailPath(itemId)} className={linkClass}>
      <span aria-hidden="true">←</span> Back to item
    </Link>
  );

  if (itemQuery.isPending || activeClaim.isPending) return <LoadingState label="Loading item..." />;
  if (itemQuery.isError || mutation.error?.status === 404) {
    const gone = itemQuery.error?.status === 404 || mutation.error?.status === 404;
    return (
      <div className="space-y-4">
        {backLink}
        {gone ? (
          <EmptyState
            title="This item can no longer be claimed"
            message="It may have been claimed by its owner or removed from the catalog."
            action={
              <Link to={ROUTES.items} className={secondaryButton}>
                Browse found items
              </Link>
            }
          />
        ) : (
          <ErrorState error={itemQuery.error} onRetry={itemQuery.refetch} />
        )}
      </div>
    );
  }

  const item = itemQuery.data;
  const trimmed = message.trim().length;
  const fieldError = localError || fieldErrorsFrom(mutation.error).claim_message;
  const claimed = activeClaim.claim || existingClaim;
  const hasActiveClaim = Boolean(claimed) || mutation.error?.status === 409;

  const submit = (event) => {
    event.preventDefault();
    if (trimmed < CLAIM_MESSAGE_MIN) {
      setLocalError(`Write at least ${CLAIM_MESSAGE_MIN} characters.`);
      return;
    }
    setLocalError(null);
    mutation.mutate();
  };

  return (
    <div className="max-w-3xl space-y-6">
      {backLink}
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Claim this item</h1>
        <p className="mt-1 text-sm text-slate-600">
          Describe details only the owner would know: marks, contents, lock screen, serial number. Staff compare competing claims
          and may ask follow-up questions.
        </p>
      </header>

      <section className={`${cardPadded}`} aria-label="Item being claimed">
        <span className="text-xs font-semibold uppercase tracking-wide text-blue-700">{categoryLabel(item.category)}</span>
        <h2 className="mt-1 text-lg font-semibold text-slate-900">{item.title}</h2>
        <p className="mt-1 text-sm text-slate-600">
          {item.location_found_or_lost || 'Location not recorded'}
          {item.found_date && ` · Found ${formatCalendarDate(item.found_date)}`}
        </p>
      </section>

      {hasActiveClaim ? (
        <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <p className="font-semibold">You already have an active claim on this item.</p>
          <p className="mt-1">You can follow it, or message staff, from the claim page.</p>
          <div className="mt-3 flex gap-3">
            {claimed ? (
              <Link to={claimDetailPath(claimed.id)} className={primaryButton}>
                Open my claim
              </Link>
            ) : (
              <Link to={ROUTES.studentHome} className={primaryButton}>
                See my claims
              </Link>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className={`${cardPadded} space-y-4`} aria-busy={mutation.isPending}>
          <div>
            <label htmlFor={`${id}-message`} className={labelClass}>
              Why is this yours? <span className="text-rose-600" aria-hidden="true">*</span>
            </label>
            <textarea
              id={`${id}-message`}
              rows={6}
              value={message}
              maxLength={CLAIM_MESSAGE_MAX}
              onChange={(e) => {
                setMessage(e.target.value);
                if (localError) setLocalError(null);
              }}
              aria-invalid={Boolean(fieldError)}
              aria-describedby={`${id}-hint`}
              disabled={mutation.isPending}
              className={fieldClass}
              required
            />
            <div id={`${id}-hint`} className="mt-1 flex justify-between gap-3 text-xs">
              <span className={fieldError ? 'text-rose-700' : 'text-slate-500'}>
                {fieldError || `Between ${CLAIM_MESSAGE_MIN} and ${CLAIM_MESSAGE_MAX} characters.`}
              </span>
              <span className={trimmed > 0 && trimmed < CLAIM_MESSAGE_MIN ? 'text-amber-700' : 'text-slate-500'} aria-live="polite">
                {message.length}/{CLAIM_MESSAGE_MAX}
              </span>
            </div>
          </div>
          {mutation.error && !(mutation.error.status === 422 && fieldError) && <FormError error={mutation.error} />}
          <div className="flex gap-3">
            <button type="submit" className={primaryButton} disabled={mutation.isPending}>
              {mutation.isPending ? 'Submitting...' : 'Submit claim'}
            </button>
            <Link to={itemDetailPath(itemId)} className={secondaryButton}>
              Cancel
            </Link>
          </div>
        </form>
      )}
    </div>
  );
}
