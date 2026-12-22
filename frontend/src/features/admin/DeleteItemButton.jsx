import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { deleteItem } from '../../api/services/itemsService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { isApiError } from '../../api';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import FormError from '../../components/ui/FormError';
import { formErrorMessage } from '../../components/ui/formErrors';

const small =
  'touch-target inline-flex items-center rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:opacity-50';

/** Delete (soft delete) an item, after confirmation. `onDeleted` runs after the server accepted it. */
export default function DeleteItemButton({ item, onDeleted, className = small, label = 'Delete' }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({
    mutationFn: () => deleteItem(item.id),
    onSuccess: () => {
      setOpen(false);
      queryClient.removeQueries({ queryKey: queryKeys.items.detail(item.id) });
      invalidateKeys(queryClient, queryKeys.items.all, queryKeys.claims.all, queryKeys.reports.all);
      onDeleted?.(item);
    },
    // Already deleted, or a claim arrived meanwhile: refresh so the list matches the server.
    onError: (error) => {
      if ([404, 409].includes(error?.status)) invalidateKeys(queryClient, queryKeys.items.all);
    },
  });
  // The server explains why it refused (open claims). Show that instead of the generic "conflict" text.
  const message = isApiError(mutation.error) && mutation.error.details?.reason ? mutation.error.message : formErrorMessage(mutation.error);

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} aria-label={`${label} ${item.title}`}>
        {label}
      </button>
      <ConfirmDialog
        open={open}
        title="Delete this item?"
        confirmLabel="Delete item"
        tone="danger"
        busy={mutation.isPending}
        onConfirm={() => mutation.mutate()}
        onCancel={() => {
          setOpen(false);
          mutation.reset();
        }}
      >
        <p>
          “{item.title}” is removed from the catalog and from the admin lists, and its photos are deleted. This cannot be undone from the app.
        </p>
        <p>Claims that were already handed over, rejected or withdrawn keep their history. An item with a pending or approved claim cannot be deleted.</p>
        <FormError message={message} />
      </ConfirmDialog>
    </>
  );
}
