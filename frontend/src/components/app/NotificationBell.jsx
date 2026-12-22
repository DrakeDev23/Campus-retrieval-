import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useNotifications } from '../../hooks/useNotifications';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { ROUTES, messageThreadPath } from '../../routes/paths';
import { Bell } from './icons';

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export default function NotificationBell() {
  const { isAdmin } = useCurrentUser();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  const { query, unreadCount: total, items: entries } = useNotifications();

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const who = isAdmin ? 'The student' : 'Campus staff';

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="relative p-3 lg:p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        aria-label={total ? `Notifications, ${total} unread` : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="true"
      >
        <Bell className="w-5 h-5" />
        {total > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center"
          >
            {total > 99 ? '99+' : total}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white shadow-xl z-50">
          <p className="px-4 py-3 text-sm font-bold text-slate-900 border-b border-slate-100">Notifications</p>
          {query.isError ? (
            <p className="px-4 py-4 text-sm text-slate-600">Could not load notifications.</p>
          ) : entries.length === 0 ? (
            <p className="px-4 py-4 text-sm text-slate-500">No new messages.</p>
          ) : (
            <ul className="max-h-80 overflow-y-auto divide-y divide-slate-100">
              {entries.map((n) => (
                <li key={n.claim_id}>
                  <Link
                    to={messageThreadPath(n.claim_id)}
                    onClick={() => setOpen(false)}
                    className="block px-4 py-3 hover:bg-slate-50 focus:outline-none focus-visible:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
                  >
                    <p className="text-sm font-semibold text-slate-900 truncate">{n.item_title || 'Claim'}</p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {who} sent {n.unread_count === 1 ? 'a new message' : `${n.unread_count} new messages`}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      <time dateTime={n.latest_message_at}>{timeFormat.format(new Date(n.latest_message_at))}</time>
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link
            to={ROUTES.messages}
            onClick={() => setOpen(false)}
            className="block rounded-b-xl border-t border-slate-100 px-4 py-3 text-center text-sm font-semibold text-blue-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
          >
            View all messages
          </Link>
        </div>
      )}
    </div>
  );
}
