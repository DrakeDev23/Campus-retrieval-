import React, { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listClaimMessages, sendClaimMessage } from '../../api/services/messagesService';
import { queryKeys } from '../../api/queryKeys';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { ROLE } from '../../constants/enums';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import FormError from '../../components/ui/FormError';
import { fieldClass, primaryButton, secondaryButton } from '../../components/ui/styles';
import { MESSAGE_MAX } from './claimRules';
import { safeStorage } from '../../utils/safeStorage';
import { QrImage, useHandover } from './HandoverQrCard';
import { formatTimestamp } from '../items/format';

const POLL_MS = 10_000;
/** The server returns at most this many messages per request (backend app/api/pagination.py). */
const MESSAGE_WINDOW = 100;
const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const CLAIM_SOURCE = Object.freeze({
  queryKey: queryKeys.messages.thread,
  list: listClaimMessages,
  send: sendClaimMessage,
  marksNotificationsRead: true,
  seenPrefix: 'campus-retrieval:claim-seen:',
  closedText: 'This claim is closed, so new messages cannot be sent.',
});

/** The thread for one claim by default. `source` lets another workflow with the same message shape (lost-item
 * reports) reuse the same UI with its own endpoints; `claimId` is then that workflow's record id. */
export default function ClaimMessagesThread({ claimId, closed = false, source = CLAIM_SOURCE }) {
  const id = useId();
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const listRef = useRef(null);
  const [draft, setDraft] = useState('');

  const query = useQuery({
    queryKey: source.queryKey(claimId),
    queryFn: async ({ signal }) => {
      const latest = await source.list(claimId, { signal });
      if (latest.length < MESSAGE_WINDOW) return latest;
      // Keep the earlier messages that were loaded before: each poll only brings the newest ones.
      const known = new Set(latest.map((m) => m.id));
      const loaded = queryClient.getQueryData(source.queryKey(claimId)) || [];
      const cut = loaded.findIndex((m) => known.has(m.id));
      return cut > 0 ? [...loaded.slice(0, cut), ...latest] : latest;
    },
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
  });

  const [reachedStart, setReachedStart] = useState(false);
  const earlier = useMutation({
    mutationFn: (before) => source.list(claimId, { before }),
    onSuccess: (older) => {
      if (older.length < MESSAGE_WINDOW) setReachedStart(true);
      queryClient.setQueryData(source.queryKey(claimId), (prev = []) => {
        const known = new Set(prev.map((m) => m.id));
        return [...older.filter((m) => !known.has(m.id)), ...prev];
      });
    },
  });

  const send = useMutation({
    mutationFn: (content) => source.send(claimId, content),
    onSuccess: (message) => {
      setDraft('');
      queryClient.setQueryData(source.queryKey(claimId), (prev) =>
        Array.isArray(prev) && !prev.some((m) => m.id === message.id) ? [...prev, message] : prev,
      );
      queryClient.invalidateQueries({ queryKey: source.queryKey(claimId) });
    },
  });

  // Loading the thread marks it read on the server, so refresh the notification count and the inbox.
  const loadedAt = query.dataUpdatedAt;
  useEffect(() => {
    if (!loadedAt || !source.marksNotificationsRead) return;
    queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
    queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all });
  }, [loadedAt, queryClient, source.marksNotificationsRead]);

  const count = query.data?.length ?? 0;
  const newestId = query.data?.[count - 1]?.id;
  const lastOtherMessage = [...(query.data || [])].reverse().find((m) => m.sender_user_id !== user.id);
  const seenKey = `${source.seenPrefix}${claimId}`;
  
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
  }, [newestId]); // a new message, not older ones being added on top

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
          {count >= MESSAGE_WINDOW && !reachedStart && (
            <li className="text-center">
              <button type="button" className={secondaryButton} disabled={earlier.isPending} onClick={() => earlier.mutate(query.data[0].id)}>
                {earlier.isPending ? 'Loading...' : 'Load earlier messages'}
              </button>
              <FormError error={earlier.error} />
            </li>
          )}
          {count === 0 && <li className="text-sm text-slate-500 p-2">No messages yet.</li>}
          {query.data.map((m) => {
            const mine = m.sender_user_id === user.id;
            if (m.kind === 'handover_qr') return <HandoverQrMessage key={m.id} message={m} claimId={claimId} mine={mine} />;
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
          {source.closedText}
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

/** The message staff send with the pickup QR. The code is never in the message: the claimant fetches it, staff only see its status. */
function HandoverQrMessage({ message, claimId, mine }) {
  const query = useHandover(claimId);
  const status = query.data;
  const current = status && status.token_id === message.handover_token_id;
  let body;
  if (query.isPending) body = <p>Loading...</p>;
  else if (!current) body = <p>This QR code was replaced by a newer one.</p>;
  else if (status.state === 'active' && status.qr_token) {
    body = (
      <div className="space-y-2">
        <QrImage token={status.qr_token} label="Your pickup QR code" size={176} />
        <p className="text-xs">Show it at the desk with your student ID. Valid until {formatTimestamp(status.expires_at)}.</p>
      </div>
    );
  } else if (status.state === 'active') body = <p>QR code sent. Valid until {formatTimestamp(status.expires_at)}.</p>;
  else if (status.state === 'redeemed') body = <p>This QR code was used and the item was handed over.</p>;
  else if (status.state === 'expired') body = <p>This QR code has expired. Staff can send a new one.</p>;
  else body = <p>This QR code is no longer valid.</p>;
  return (
    <li className={`flex ${mine ? 'justify-end' : 'justify-start'}`} data-testid="handover-qr-message">
      <div className="max-w-[85%] rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
        <p className="text-[11px] font-semibold text-emerald-800">
          {mine ? 'You' : 'Campus staff'} · <time dateTime={message.created_at}>{timeFormat.format(new Date(message.created_at))}</time>
        </p>
        <p className="mt-0.5 font-semibold">Pickup QR code</p>
        <div className="mt-1">{body}</div>
      </div>
    </li>
  );
}
