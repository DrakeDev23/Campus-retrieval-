import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listConversations } from '../../api/services/conversationsService';
import { queryKeys } from '../../api/queryKeys';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { PAGINATION } from '../../constants/enums';
import { ROUTES, messageThreadPath } from '../../routes/paths';
import EmptyState from '../../components/feedback/EmptyState';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import { primaryButton } from '../../components/ui/styles';
import ClaimStatusBadge from '../claims/ClaimStatusBadge';
import { personName } from '../home/displayName';
import Pagination from '../items/Pagination';
import { formatTimestamp } from '../items/format';

const PAGE_SIZE = PAGINATION.DEFAULT_PAGE_SIZE;

export default function MessagesPage() {
  const { isAdmin } = useCurrentUser();
  const [page, setPage] = useState(1);
  const params = { page, pageSize: PAGE_SIZE };
  const query = useQuery({
    queryKey: queryKeys.conversations.list(params),
    queryFn: ({ signal }) => listConversations(params, { signal }),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

  return (
    <div className="max-w-3xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Messages</h1>
        <p className="mt-1 text-sm text-slate-600">
          {isAdmin
            ? 'Conversations with claimants, one per claim. Conversations with unread replies come first.'
            : 'Your conversations with Campus Security, one per claim. Conversations with unread replies come first.'}
        </p>
      </header>

      {query.isPending ? (
        <LoadingState label="Loading messages..." variant="rows" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : query.data.items.length === 0 ? (
        <EmptyState
          title="No messages yet"
          message={
            isAdmin
              ? 'Conversations appear here once staff or a claimant writes on a claim.'
              : 'When staff message you about a claim, the conversation appears here.'
          }
          action={
            !isAdmin && (
              <Link to={ROUTES.items} className={primaryButton}>
                Browse found items
              </Link>
            )
          }
        />
      ) : (
        <>
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden" aria-label="Conversations">
            {query.data.items.map((c) => (
              <ConversationRow key={c.claim_id} conversation={c} isAdmin={isAdmin} />
            ))}
          </ul>
          <Pagination
            page={page}
            totalPages={Math.max(1, Math.ceil(query.data.total / PAGE_SIZE))}
            onPageChange={setPage}
            disabled={query.isPlaceholderData}
          />
        </>
      )}
    </div>
  );
}

function ConversationRow({ conversation: c, isAdmin }) {
  const unread = c.unread_count > 0;
  const who = isAdmin && c.claimant ? personName(c.claimant) : null;
  return (
    <li>
      <Link
        to={messageThreadPath(c.claim_id)}
        className={`flex items-start gap-3 px-4 py-4 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${
          unread ? 'bg-blue-50/40' : ''
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className={`truncate text-sm text-slate-900 ${unread ? 'font-bold' : 'font-semibold'}`}>{c.item_title || 'Item'}</p>
            <ClaimStatusBadge status={c.claim_status} />
          </div>
          {who && <p className="mt-0.5 text-xs text-slate-500 truncate">Claimant: {who}</p>}
          <p className={`mt-1 text-sm truncate ${unread ? 'text-slate-900' : 'text-slate-600'}`}>
            {c.last_message_from_me && <span className="text-slate-500">You: </span>}
            {c.last_message_preview}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <time dateTime={c.last_message_at} className="text-[11px] text-slate-500">
            {formatTimestamp(c.last_message_at)}
          </time>
          {unread && (
            <span
              className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-bold flex items-center justify-center"
              aria-label={`${c.unread_count} unread`}
            >
              {c.unread_count > 99 ? '99+' : c.unread_count}
            </span>
          )}
        </div>
      </Link>
    </li>
  );
}
