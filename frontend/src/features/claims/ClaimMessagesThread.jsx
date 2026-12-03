import React, { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listClaimMessages, sendClaimMessage } from '../../api/services/messagesService';
import { queryKeys } from '../../api/queryKeys';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { ROLE } from '../../constants/enums';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import FormError from '../../components/ui/FormError';
import { fieldClass, primaryButton } from '../../components/ui/styles';
import { MESSAGE_MAX } from './claimRules';
import { safeStorage } from '../../utils/safeStorage';

const POLL_MS = 10_000;
const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export default function ClaimMessagesThread({ claimId, closed = false }) {
  const id = useId();
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const listRef = useRef(null);
  const [draft, setDraft] = useState('');

  const query = useQuery({
    queryKey: queryKeys.messages.thread(claimId),
    queryFn: ({ signal }) => listClaimMessages(claimId, { signal }),
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
  });

  const send = useMutation({
    mutationFn: (content) => sendClaimMessage(claimId, content),
    onSuccess: (message) => {
      setDraft('');
      queryClient.setQueryData(queryKeys.messages.thread(claimId), (prev) =>
        Array.isArray(prev) && !prev.some((m) => m.id === message.id) ? [...prev, message] : prev,
      );
      queryClient.invalidateQueries({ queryKey: queryKeys.messages.thread(claimId) });
    },
  });

  const count = query.data?.length ?? 0;
  const lastOtherMessage = [...(query.data || [])].reverse().find((m) => m.sender_user_id !== user.id);
  const seenKey = `campus-retrieval:claim-seen:${claimId}`;
  
  const [seenAtOpen] = useState(() => safeStorage.get(seenKey));
  const [dismissedId, setDismissedId] = useState(null);
  const hasNewReply = Boolean(
    lastOtherMessage && seenAtOpen && seenAtOpen !== lastOtherMessage.id && dismissedId !== lastOtherMessage.id,
  );

  useEffect(() => {
    if (lastOtherMessage) safeStorage.set(seenKey, lastOtherMessage.id);
  }, [seenKey, lastOtherMessage]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count]);

  const submit = (event) => {
    event.preventDefault();
    const content = draft.trim();
    if (content && !send.isPending) send.mutate(content);
  };

  const senderLabel = (m) => {
    if (m.sender_user_id === user.id) return 'You';
    return m.sender_role === ROLE.ADMINISTRATOR ? 'Campus staff' : 'Student';
  };

  return (
    <div className="space-y-4">
      {hasNewReply && (
        <div className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800" role="status">
          <span>New reply received</span>
          <button type="button" onClick={() => setDismissedId(lastOtherMessage.id)} className="underline hover:text-blue-950">
            Dismiss
          </button>
        </div>
      )}
      {query.isPending ? (
        <LoadingState label="Loading messages..." />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <ol
          ref={listRef}
          aria-label="Messages"
          aria-live="polite"
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- scrollable region must be keyboard focusable
          tabIndex={0}
          className="max-h-96 overflow-y-auto space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          {count === 0 && <li className="text-sm text-slate-500 p-2">No messages yet.</li>}
          {query.data.map((m) => {
            const mine = m.sender_user_id === user.id;
            return (
              <li key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${mine ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-800'}`}>
                  <p className={`text-[11px] font-semibold ${mine ? 'text-blue-100' : 'text-slate-500'}`}>
                    {senderLabel(m)} · <time dateTime={m.created_at}>{timeFormat.format(new Date(m.created_at))}</time>
                  </p>
                  <p className="mt-0.5 whitespace-pre-line break-words">{m.content}</p>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {closed ? (
        <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600" role="note">
          This claim is closed, so new messages cannot be sent.
        </p>
      ) : (
      <form onSubmit={submit} className="space-y-2">
        <label htmlFor={`${id}-draft`} className="sr-only">
          Write a message
        </label>
        <textarea
          id={`${id}-draft`}
          rows={3}
          value={draft}
          maxLength={MESSAGE_MAX}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(e);
          }}
          placeholder="Write a message..."
          disabled={send.isPending}
          className={fieldClass}
          aria-describedby={`${id}-hint`}
        />
        <div className="flex items-center justify-between gap-3">
          <span id={`${id}-hint`} className="text-xs text-slate-500">
            {draft.length}/{MESSAGE_MAX} · Ctrl+Enter to send
          </span>
          <button type="submit" className={primaryButton} disabled={!draft.trim() || send.isPending}>
            {send.isPending ? 'Sending...' : 'Send'}
          </button>
        </div>
        <FormError error={send.error} />
      </form>
      )}
    </div>
  );
}
