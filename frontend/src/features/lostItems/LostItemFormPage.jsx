import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createLostItem } from '../../api/services/lostItemsService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { ROUTES, lostItemPath } from '../../routes/paths';
import FormError from '../../components/ui/FormError';
import Notice from '../../components/ui/Notice';
import PhotoPicker from '../../components/ui/PhotoPicker';
import { DUPLICATE_FLASH, duplicateOf, fieldErrorsFrom } from '../../components/ui/formErrors';
import { cardPadded, linkClass, primaryButton, secondaryButton } from '../../components/ui/styles';
import LostItemFields from './LostItemFields';
import { emptyLostItem, validateLostItem } from './lostItemForm';

export default function LostItemFormPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [values, setValues] = useState(emptyLostItem);
  const [photo, setPhoto] = useState(null);
  const [errors, setErrors] = useState({});

  const mutation = useMutation({
    mutationFn: () =>
      createLostItem({
        title: values.title.trim(),
        category: values.category,
        description: values.description.trim(),
        lastKnownLocation: values.last_known_location.trim(),
        dateLost: values.date_lost,
        identifyingDetails: values.identifying_details.trim(),
        photo,
      }),
    onSuccess: async (report) => {
      await invalidateKeys(queryClient, queryKeys.lostItems.all);
      navigate(lostItemPath(report.id), { state: { flash: 'Lost item reported. Other students and campus staff can now see it, and you can follow its status here.' } });
    },
    onError: async (error) => {
      const existing = duplicateOf(error);
      if (!existing) return setErrors(fieldErrorsFrom(error));
      await invalidateKeys(queryClient, queryKeys.lostItems.all);
      return navigate(lostItemPath(existing), { state: { flash: DUPLICATE_FLASH } });
    },
  });

  const update = (patch) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors((e) => {
      const next = { ...e };
      Object.keys(patch).forEach((k) => delete next[k]);
      return next;
    });
  };

  const submit = (event) => {
    event.preventDefault();
    const found = validateLostItem(values);
    setErrors(found);
    if (Object.keys(found).length === 0) mutation.mutate();
  };

  const serverError = mutation.error;
  const photoError = serverError && [413, 415].includes(serverError.status) ? serverError.message : null;
  const hasFieldErrors = Object.keys(errors).length > 0;

  return (
    <div className="max-w-3xl space-y-6">
      <header>
        <Link to={ROUTES.lostItems} className={linkClass}>
          <span aria-hidden="true">←</span> Back to lost items
        </Link>
        <h1 className="mt-3 text-2xl font-bold text-slate-900">Report a lost item</h1>
        <p className="mt-1 text-sm text-slate-600">Describe what you lost. The report is visible to other students so they can help look for it.</p>
      </header>

      <Notice tone="info">
        Did you <strong>find</strong> something instead?{' '}
        <Link to="/reports/new?type=found" className="font-semibold underline">
          Report a found item
        </Link>
        .
      </Notice>

      <form onSubmit={submit} noValidate className={`${cardPadded} space-y-5`} aria-busy={mutation.isPending}>
        <LostItemFields idPrefix="lost" values={values} errors={errors} onChange={update} disabled={mutation.isPending} />
        <PhotoPicker file={photo} onChange={setPhoto} disabled={mutation.isPending} error={photoError} />
        {hasFieldErrors && <FormError message="Fix the highlighted fields and try again." />}
        {serverError && !photoError && !hasFieldErrors && <FormError error={serverError} />}
        <div className="flex flex-wrap gap-3 pt-2">
          <button type="submit" className={primaryButton} disabled={mutation.isPending}>
            {mutation.isPending ? 'Submitting...' : 'Submit report'}
          </button>
          <Link to={ROUTES.lostItems} className={secondaryButton}>
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
