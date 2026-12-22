import React, { useId, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getLostItem, setLostItemStatus } from '../../api/services/lostItemsService';
import { listItems } from '../../api/services/itemsService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { LOST_ITEM_STATUS } from '../../constants/enums';
import { categoryLabel } from '../../constants/catalog';
import { ROUTES, adminItemClaimsPath, adminItemPath } from '../../routes/paths';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import FormError from '../../components/ui/FormError';
import Notice from '../../components/ui/Notice';
import { cardPadded, dangerButton, fieldClass, labelClass, linkClass, primaryButton, secondaryButton, successButton } from '../../components/ui/styles';
import ClaimMessagesThread from '../claims/ClaimMessagesThread';
import { personName } from '../home/displayName';
import { formatCalendarDate, formatTimestamp } from '../items/format';
import LostItemPhoto from './LostItemPhoto';
import LostItemStatusBadge, { LostItemTypeBadge } from './LostItemStatusBadge';
import { LOST_ITEM_MESSAGES } from './messageSource';

const FINAL = [LOST_ITEM_STATUS.RECOVERED, LOST_ITEM_STATUS.CLOSED];

export default function AdminLostItemPage() {
  const { lostItemId } = useParams();
  const { user } = useCurrentUser();
  const query = useQuery({
    queryKey: queryKeys.lostItems.detail(lostItemId),
    queryFn: ({ signal }) => getLostItem(lostItemId, { signal }),
  });
  const [flash, setFlash] = useState(null);

  const backLink = (
    <Link to={ROUTES.adminLostItems} className={linkClass}>
      <span aria-hidden="true">←</span> Back to lost items
    </Link>
  );
  if (query.isPending) return <LoadingState label="Loading report..." />;
  if (query.isError) {
    return (
      <div className="space-y-4">
        {backLink}
        <ErrorState error={query.error} onRetry={query.refetch} />
      </div>
    );
  }

  const report = query.data;
  const final = FINAL.includes(report.status);
  const own = report.reporter_id === user.id;
  const facts = [
    ['Category', categoryLabel(report.category)],
    ['Last known location', report.last_known_location],
    ['Date lost', formatCalendarDate(report.date_lost)],
    ['Reported', formatTimestamp(report.created_at)],
    ['Status changed', formatTimestamp(report.status_changed_at)],
  ].filter(([, v]) => v);

  return (
    <div className="max-w-5xl space-y-6">
      {backLink}
      {flash && (
        <Notice tone="success" onDismiss={() => setFlash(null)}>
          {flash}
        </Notice>
      )}
      <header>
        <div className="flex flex-wrap items-center gap-2">
          <LostItemTypeBadge />
          <LostItemStatusBadge status={report.status} />
        </div>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">{report.title}</h1>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
        <div className="space-y-6">
          <section className={`${cardPadded} space-y-4`}>
            <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto]">
              <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line">{report.description}</p>
              {report.photo && (
                <LostItemPhoto photo={report.photo} alt={`Photo of ${report.title}`} className="h-40 w-full rounded-xl border border-slate-200 sm:w-52" onExpired={query.refetch} />
              )}
            </div>
            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 border-t border-slate-100 pt-4">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
                  <dd className="mt-1 text-sm font-medium text-slate-900 break-words">{value}</dd>
                </div>
              ))}
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Reporter</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900 break-all">
                  {personName(report.reporter)}
                  <span className="block text-xs font-normal text-slate-500">
                    {report.reporter?.email}
                    {report.reporter?.student_id && ` · ID ${report.reporter.student_id}`}
                  </span>
                </dd>
              </div>
            </dl>
            {report.identifying_details && (
              <div className="border-t border-slate-100 pt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Identifying details (use these to verify ownership)</p>
                <p className="mt-1 text-sm text-slate-800 whitespace-pre-line">{report.identifying_details}</p>
              </div>
            )}
            {report.status_note && (
              <div className="border-t border-slate-100 pt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Staff note</p>
                <p className="mt-1 text-sm text-slate-800 whitespace-pre-line">{report.status_note}</p>
              </div>
            )}
          </section>

          {report.matched_item && <MatchedItem report={report} />}

          <section className={cardPadded} aria-labelledby="admin-lost-messages">
            <h2 id="admin-lost-messages" className="mb-3 text-base font-semibold text-slate-900">
              Messages with {personName(report.reporter)}
            </h2>
            {own ? (
              <Notice tone="warning">This is your own report, so you cannot message or act on it. Another administrator must handle it.</Notice>
            ) : (
              <ClaimMessagesThread claimId={report.id} closed={final} source={LOST_ITEM_MESSAGES} />
            )}
          </section>
        </div>

        <div className="space-y-6">
          {final ? (
            <Notice tone="info">This report is {report.status}. It is final and read-only.</Notice>
          ) : own ? (
            <Notice tone="warning">You cannot change the status of your own report.</Notice>
          ) : (
            <StatusPanel report={report} onChanged={(msg) => setFlash(msg)} />
          )}
        </div>
      </div>
    </div>
  );
}

function MatchedItem({ report }) {
  const item = report.matched_item;
  return (
    <section className={`${cardPadded} space-y-2`} aria-labelledby="matched-heading">
      <h2 id="matched-heading" className="text-base font-semibold text-slate-900">
        Possible match
      </h2>
      <p className="text-sm text-slate-700">
        <strong>{item.title}</strong> (found item, {item.item_status})
      </p>
      <p className="text-xs text-slate-500">
        Pointing at a found item does not claim or reserve it. The owner still has to submit a claim and staff complete the handover in the normal claim flow.
      </p>
      <div className="flex flex-wrap gap-2">
        <Link to={adminItemPath(item.id)} className={secondaryButton}>
          Manage found item
        </Link>
        <Link to={adminItemClaimsPath(item.id)} className={secondaryButton}>
          View its claims
        </Link>
      </div>
    </section>
  );
}

function StatusPanel({ report, onChanged }) {
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = useState(null);
  const [note, setNote] = useState('');
  const [matchId, setMatchId] = useState(null);
  const potential = report.status === LOST_ITEM_STATUS.POTENTIAL_MATCH;
  const id = useId();

  const mutation = useMutation({
    mutationFn: (body) => setLostItemStatus(report.id, body),
    onSuccess: (updated, body) => {
      queryClient.setQueryData(queryKeys.lostItems.detail(report.id), updated);
      invalidateKeys(queryClient, queryKeys.lostItems.all);
      setConfirm(null);
      setNote('');
      setMatchId(null);
      onChanged(
        { potential_match: 'Marked as a potential match. The student was notified.', recovered: 'Marked as recovered.', closed: 'Report closed.', open: 'Report reopened.' }[body.status],
      );
    },
    onError: (error) => {
      if (error?.status === 409) invalidateKeys(queryClient, queryKeys.lostItems.all);
    },
  });

  const trimmed = note.trim();
  return (
    <section className={`${cardPadded} space-y-6`} aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className="text-base font-semibold text-slate-900">
        Update status
      </h2>

      <MatchFinder report={report} selected={matchId} onSelect={setMatchId} disabled={mutation.isPending} />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={primaryButton}
          disabled={!matchId || mutation.isPending}
          onClick={() => mutation.mutate({ status: LOST_ITEM_STATUS.POTENTIAL_MATCH, matchedItemId: matchId, note: trimmed || undefined })}
        >
          {potential ? 'Change possible match' : 'Mark as potential match'}
        </button>
        {potential && (
          <button type="button" className={secondaryButton} disabled={mutation.isPending} onClick={() => mutation.mutate({ status: LOST_ITEM_STATUS.OPEN })}>
            Not a match: reopen
          </button>
        )}
      </div>

      <div className="space-y-2 border-t border-slate-100 pt-4">
        <label htmlFor={`${id}-note`} className={labelClass}>
          Note (required to mark as recovered)
        </label>
        <textarea
          id={`${id}-note`}
          rows={3}
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="How ownership was verified, e.g. student ID checked and details matched"
          className={fieldClass}
          disabled={mutation.isPending}
        />
        <p className="text-xs text-slate-500">Staff only. Never shown to students.</p>
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="button" className={successButton} disabled={!trimmed || mutation.isPending} onClick={() => setConfirm(LOST_ITEM_STATUS.RECOVERED)}>
            Mark as recovered
          </button>
          <button type="button" className={dangerButton} disabled={mutation.isPending} onClick={() => setConfirm(LOST_ITEM_STATUS.CLOSED)}>
            Close report
          </button>
        </div>
      </div>

      <FormError error={mutation.error} />

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm === LOST_ITEM_STATUS.RECOVERED ? 'Mark as recovered?' : 'Close this report?'}
        confirmLabel={confirm === LOST_ITEM_STATUS.RECOVERED ? 'Mark recovered' : 'Close report'}
        tone={confirm === LOST_ITEM_STATUS.RECOVERED ? 'primary' : 'danger'}
        busy={mutation.isPending}
        onConfirm={() => mutation.mutate({ status: confirm, note: trimmed || undefined })}
        onCancel={() => {
          setConfirm(null);
          mutation.reset();
        }}
      >
        <p>
          {confirm === LOST_ITEM_STATUS.RECOVERED
            ? 'Confirm that you verified the student owns the item. A recovered report is final. This does not hand over any found item: use the claim flow for that.'
            : 'A closed report is final and disappears from the student feed.'}
        </p>
        <FormError error={mutation.error} />
      </ConfirmDialog>
    </section>
  );
}

/** Looks through active found items (same admin search as the Found items page). Choosing one only fills a form. */
function MatchFinder({ report, selected, onSelect, disabled }) {
  const id = useId();
  const [keyword, setKeyword] = useState('');
  const [byCategory, setByCategory] = useState(true);
  const [submitted, setSubmitted] = useState({ keyword: '' });
  const params = { keyword: submitted.keyword || undefined, category: byCategory ? report.category : undefined, status: 'active', page: 1, pageSize: 6 };

  const query = useQuery({
    queryKey: queryKeys.items.list({ ...params, forLostItem: report.id }),
    queryFn: ({ signal }) => listItems(params, { signal }),
  });

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold text-slate-900">Find a matching found item</h3>
      <form
        role="search"
        aria-label="Search found items"
        onSubmit={(e) => {
          e.preventDefault();
          setSubmitted({ keyword: keyword.trim() });
        }}
        className="flex gap-2"
      >
        <label htmlFor={`${id}-kw`} className="sr-only">
          Search found items
        </label>
        <input id={`${id}-kw`} type="search" value={keyword} maxLength={200} onChange={(e) => setKeyword(e.target.value)} placeholder="Keyword" className={fieldClass} />
        <button type="submit" className={secondaryButton}>
          Search
        </button>
      </form>
      <label className="flex items-center gap-2 text-xs text-slate-600">
        <input type="checkbox" checked={byCategory} onChange={(e) => setByCategory(e.target.checked)} />
        <span>Only {categoryLabel(report.category)}</span>
      </label>
      {query.isPending ? (
        <LoadingState label="Searching found items..." />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : query.data.items.length === 0 ? (
        <p className="text-sm text-slate-600">No active found items match. Try another keyword or all categories.</p>
      ) : (
        <ul className="space-y-1.5">
          {query.data.items.map((item) => (
            <li key={item.id}>
              {/* eslint-disable-next-line jsx-a11y/label-has-associated-control -- the label text is the item title below; the rule cannot see it through the expression */}
              <label className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm ${selected === item.id ? 'border-blue-500 bg-blue-50' : 'border-slate-200'}`}>
                <input type="radio" name={`${id}-match`} checked={selected === item.id} onChange={() => onSelect(item.id)} disabled={disabled} className="mt-1" />
                <span className="min-w-0">
                  <span className="block font-medium text-slate-900">{item.title}</span>
                  <span className="block text-xs text-slate-500 break-words">
                    {categoryLabel(item.category)} · {item.location_found_or_lost || 'Location not recorded'}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
