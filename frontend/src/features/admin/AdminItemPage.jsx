import React, { useId, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getItem, updateItem, updateItemStatus } from '../../api/services/itemsService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { ITEM_STATUS } from '../../constants/enums';
import { categoryLabel } from '../../constants/catalog';
import { ADMIN_TAB, ROUTES, adminItemClaimsPath, adminTabPath, itemDetailPath } from '../../routes/paths';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import FormError from '../../components/ui/FormError';
import Notice from '../../components/ui/Notice';
import { fieldErrorsFrom } from '../../components/ui/formErrors';
import { cardPadded, dangerButton, fieldClass, labelClass, linkClass, primaryButton } from '../../components/ui/styles';
import ItemStatusBadge from '../items/ItemStatusBadge';
import { formatCalendarDate, formatTimestamp } from '../items/format';
import ItemFields from './ItemFields';
import DeleteItemButton from './DeleteItemButton';
import ItemPhotoManager from './ItemPhotoManager';
import { changedFields, itemToValues, validateItem } from './itemForm';

const invalidateAdmin = (queryClient) =>
  invalidateKeys(queryClient, queryKeys.items.all, queryKeys.claims.all, queryKeys.reports.all, queryKeys.users.all, queryKeys.handover.all);

export default function AdminItemPage() {
  const { itemId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [flash, setFlash] = useState(location.state?.flash || null);

  const query = useQuery({
    queryKey: queryKeys.items.detail(itemId),
    queryFn: ({ signal }) => getItem(itemId, { signal }),
  });

  const backLink = (
    <Link to={adminTabPath(ADMIN_TAB.CATALOG)} className={linkClass}>
      <span aria-hidden="true">←</span> Back to catalog
    </Link>
  );

  if (query.isPending) return <LoadingState label="Loading item..." />;
  if (query.isError) {
    return (
      <div className="space-y-4">
        {backLink}
        <ErrorState error={query.error} onRetry={query.refetch} />
      </div>
    );
  }

  const item = query.data;
  return (
    <div className="space-y-6">
      {backLink}
      {flash && (
        <Notice tone="success" onDismiss={() => setFlash(null)}>
          {flash}
        </Notice>
      )}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-blue-700">{categoryLabel(item.category)}</span>
            <ItemStatusBadge status={item.item_status} />
          </div>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{item.title}</h1>
          <p className="mt-1 text-xs text-slate-500">
            Listed {formatTimestamp(item.created_at)} · Updated {formatTimestamp(item.updated_at)}
            {item.resolved_at && ` · Closed ${formatTimestamp(item.resolved_at)}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-4">
          <Link to={itemDetailPath(item.id)} className={linkClass}>
            Catalog view
          </Link>
          <Link to={adminItemClaimsPath(item.id)} className={linkClass}>
            Claims{item.pending_claim_count ? ` (${item.pending_claim_count} pending)` : ''}
          </Link>
          <DeleteItemButton
            item={item}
            label="Delete item"
            className={dangerButton}
            onDeleted={(deleted) => navigate(ROUTES.items, { state: { flash: `“${deleted.title}” was deleted.` } })}
          />
        </div>
      </header>

      <StatusActions item={item} onDone={setFlash} />

      <div className="grid gap-6 lg:grid-cols-2 items-start">
        <EditItem key={item.updated_at} item={item} onSaved={() => setFlash('Item details saved.')} />
        <ItemPhotoManager itemId={item.id} title={item.title} />
      </div>
    </div>
  );
}

function StatusActions({ item, onDone }) {
  const queryClient = useQueryClient();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const archive = useMutation({
    mutationFn: () => updateItemStatus(item.id, { itemStatus: ITEM_STATUS.ARCHIVED, note: note.trim() || undefined }),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.items.detail(item.id), updated);
      invalidateAdmin(queryClient);
      setOpen(false);
      onDone('Item archived. It is no longer listed for students.');
    },
  });

  if (item.item_status === ITEM_STATUS.CLAIMED) {
    return (
      <Notice tone="info">
        A claim was approved for this item. Confirm the handover once the owner has collected it:{' '}
        <Link to={adminTabPath(ADMIN_TAB.HANDOVER)} className="font-semibold underline">
          go to handover
        </Link>
        .
      </Notice>
    );
  }
  if (item.item_status !== ITEM_STATUS.ACTIVE) {
    return <Notice tone="info">This item is {item.item_status}. Its status can no longer change.</Notice>;
  }
  return (
    <div className={`${cardPadded} flex flex-wrap items-center justify-between gap-3`}>
      <p className="text-sm text-slate-600">
        Archive the item when the retention period ends or it was disposed of.
        {item.pending_claim_count > 0 && ` Its ${item.pending_claim_count} pending claim(s) will be rejected.`}
      </p>
      <button type="button" className={dangerButton} onClick={() => setOpen(true)}>
        Archive item
      </button>
      <ConfirmDialog
        open={open}
        title="Archive this item?"
        confirmLabel="Archive"
        tone="danger"
        busy={archive.isPending}
        onConfirm={() => archive.mutate()}
        onCancel={() => {
          setOpen(false);
          archive.reset();
        }}
      >
        <p>
          “{item.title}” is removed from the student catalog.
          {item.pending_claim_count > 0 && ` ${item.pending_claim_count} pending claim(s) will be rejected automatically.`}
        </p>
        <div>
          <label htmlFor={`${id}-note`} className={labelClass}>
            Note (optional, staff only)
          </label>
          <textarea id={`${id}-note`} rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className={fieldClass} />
        </div>
        <FormError error={archive.error} />
      </ConfirmDialog>
    </div>
  );
}

function EditItem({ item, onSaved }) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState(() => itemToValues(item));
  const [errors, setErrors] = useState({});

  const mutation = useMutation({
    mutationFn: (changes) => updateItem(item.id, changes),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.items.detail(item.id), updated);
      invalidateKeys(queryClient, queryKeys.items.all, queryKeys.claims.all);
      onSaved();
    },
    onError: (error) => setErrors(fieldErrorsFrom(error)),
  });

  const changes = changedFields(item, values);
  const dirty = Object.keys(changes).length > 0;

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const found = validateItem(values);
        setErrors(found);
        if (!Object.keys(found).length && dirty) mutation.mutate(changes);
      }}
      className={`${cardPadded} space-y-5`}
      aria-labelledby="edit-item-heading"
    >
      <div>
        <h2 id="edit-item-heading" className="text-base font-semibold text-slate-900">
          Details
        </h2>
        {item.found_date && <p className="text-xs text-slate-500">Found {formatCalendarDate(item.found_date)}</p>}
      </div>
      <ItemFields idPrefix="edit-item" values={values} errors={errors} onChange={(p) => setValues((v) => ({ ...v, ...p }))} disabled={mutation.isPending} showLostDate />
      {mutation.error && !Object.keys(fieldErrorsFrom(mutation.error)).length && <FormError error={mutation.error} />}
      <button type="submit" className={primaryButton} disabled={!dirty || mutation.isPending}>
        {mutation.isPending ? 'Saving...' : 'Save changes'}
      </button>
    </form>
  );
}
