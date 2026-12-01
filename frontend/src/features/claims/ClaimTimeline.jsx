import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { getClaimHistory } from '../../api/services/claimsService';
import { queryKeys } from '../../api/queryKeys';
import { CLAIM_STATUS_LABEL } from '../../constants/enums';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import { formatTimestamp } from '../items/format';

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const when = (value) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? formatTimestamp(value) : timeFormat.format(d);
};

export default function ClaimTimeline({ claimId }) {
  const query = useQuery({
    queryKey: queryKeys.claims.history(claimId),
    queryFn: ({ signal }) => getClaimHistory(claimId, { signal }),
  });

  if (query.isPending) return <LoadingState label="Loading history..." />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  if (query.data.length === 0) return <p className="text-sm text-slate-500">No status changes recorded.</p>;

  return (
    <ol className="relative border-l border-slate-200 ml-2 space-y-5">
      {query.data.map((row) => (
        <li key={row.id} className="ml-5">
          <span aria-hidden="true" className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-white bg-blue-600" />
          <p className="text-sm font-semibold text-slate-900">
            {row.previous_status ? (
              <>
                {CLAIM_STATUS_LABEL[row.previous_status] || row.previous_status} → {CLAIM_STATUS_LABEL[row.new_status] || row.new_status}
              </>
            ) : (
              <>Submitted ({CLAIM_STATUS_LABEL[row.new_status] || row.new_status})</>
            )}
          </p>
          <p className="text-xs text-slate-500">
            <time dateTime={row.changed_at}>{when(row.changed_at)}</time>
          </p>
          {row.note && <p className="mt-1 text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">Staff note: {row.note}</p>}
        </li>
      ))}
    </ol>
  );
}
