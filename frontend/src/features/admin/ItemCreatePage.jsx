import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createItem } from '../../api/services/itemsService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { ADMIN_TAB, adminItemPath, adminTabPath } from '../../routes/paths';
import FormError from '../../components/ui/FormError';
import { fieldErrorsFrom } from '../../components/ui/formErrors';
import { cardPadded, linkClass, primaryButton, secondaryButton } from '../../components/ui/styles';
import ItemFields from './ItemFields';
import { emptyItem, itemPayload, validateItem } from './itemForm';

export default function ItemCreatePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [values, setValues] = useState(emptyItem);
  const [errors, setErrors] = useState({});

  const mutation = useMutation({
    mutationFn: () => createItem(itemPayload(values, { forCreate: true })),
    onSuccess: async (item) => {
      await invalidateKeys(queryClient, queryKeys.items.all);
      navigate(adminItemPath(item.id), { state: { flash: 'Item recorded and listed in the catalog. Add photos below.' } });
    },
    onError: (error) => setErrors(fieldErrorsFrom(error)),
  });

  const back = adminTabPath(ADMIN_TAB.CATALOG);

  return (
    <div className="max-w-3xl space-y-6">
      <header>
        <Link to={back} className={linkClass}>
          <span aria-hidden="true">←</span> Back to catalog
        </Link>
        <h1 className="mt-3 text-2xl font-bold text-slate-900">Record a found item</h1>
        <p className="mt-1 text-sm text-slate-600">For items handed in at the desk without a student report. The item is listed for students immediately.</p>
      </header>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const found = validateItem(values);
          setErrors(found);
          if (!Object.keys(found).length) mutation.mutate();
        }}
        className={`${cardPadded} space-y-5`}
        aria-busy={mutation.isPending}
      >
        <ItemFields idPrefix="new-item" values={values} errors={errors} onChange={(p) => setValues((v) => ({ ...v, ...p }))} disabled={mutation.isPending} />
        {mutation.error && !Object.keys(fieldErrorsFrom(mutation.error)).length && <FormError error={mutation.error} />}
        <div className="flex gap-3">
          <button type="submit" className={primaryButton} disabled={mutation.isPending}>
            {mutation.isPending ? 'Saving...' : 'Record item'}
          </button>
          <Link to={back} className={secondaryButton}>
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
