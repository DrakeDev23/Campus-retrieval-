import React, { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createReport } from '../../api/services/reportsService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { REPORT_TYPE } from '../../constants/enums';
import { homePathForRole } from '../../auth/guards';
import { ROUTES, reportDetailPath } from '../../routes/paths';
import FormError from '../../components/ui/FormError';
import PhotoPicker from '../../components/ui/PhotoPicker';
import { DUPLICATE_FLASH, duplicateOf, fieldErrorsFrom } from '../../components/ui/formErrors';
import { cardPadded, linkClass, primaryButton, secondaryButton } from '../../components/ui/styles';
import ReportFields from './ReportFields';
import { localToday, reportCopy, validateReport } from './reportForm';

export default function ReportFormPage() {
  const [params] = useSearchParams();
  if (params.get('type') === REPORT_TYPE.MISSING) return <Navigate to={ROUTES.lostItemNew} replace />;
  return <FoundReportForm />;
}

function FoundReportForm() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { role } = useCurrentUser();
  // This form only reports FOUND items. Lost items have their own workflow, so the old `?type=missing` links land there.
  const type = REPORT_TYPE.FOUND;
  const copy = reportCopy(type);

  const [values, setValues] = useState({ title: '', description: '', location: '', reported_date: localToday(), category: '' });
  const [photo, setPhoto] = useState(null);
  const [errors, setErrors] = useState({});

  const mutation = useMutation({
    mutationFn: () =>
      createReport({
        reportType: type,
        title: values.title.trim(),
        description: values.description.trim(),
        location: values.location.trim(),
        reportedDate: values.reported_date,
        category: values.category || undefined,
        photo,
      }),
    onSuccess: async (report) => {
      await invalidateKeys(queryClient, queryKeys.reports.all, queryKeys.users.all);
      navigate(reportDetailPath(report.id), {
        state: { flash: 'Report submitted. Staff will review it shortly; you can follow its status here and on your home page.' },
      });
    },
    onError: async (error) => {
      const existing = duplicateOf(error);
      if (!existing) return setErrors(fieldErrorsFrom(error));
      await invalidateKeys(queryClient, queryKeys.reports.all, queryKeys.users.all);
      return navigate(reportDetailPath(existing), { state: { flash: DUPLICATE_FLASH } });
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
    const found = validateReport(values);
    setErrors(found);
    if (Object.keys(found).length === 0) mutation.mutate();
  };

  const serverError = mutation.error;
  const photoError = serverError && [413, 415].includes(serverError.status) ? serverError.message : null;

  return (
    <div className="max-w-3xl space-y-6">
      <header>
        <Link to={homePathForRole(role)} className={linkClass}>
          <span aria-hidden="true">←</span> Back to home
        </Link>
        <h1 className="mt-3 text-2xl font-bold text-slate-900">{copy.heading}</h1>
        <p className="mt-1 text-sm text-slate-600">{copy.intro}</p>
      </header>

      <form onSubmit={submit} noValidate className={`${cardPadded} space-y-5`} aria-busy={mutation.isPending}>
        <p className="text-sm text-slate-600">
          Lost something instead?{' '}
          <Link to={ROUTES.lostItemNew} className={linkClass}>
            Report a lost item
          </Link>
          .
        </p>

        <ReportFields idPrefix="report" type={type} values={values} errors={errors} onChange={update} disabled={mutation.isPending} />

        <PhotoPicker file={photo} onChange={setPhoto} disabled={mutation.isPending} error={photoError} />

        {serverError && !photoError && <FormError error={serverError} />}

        <div className="flex flex-wrap gap-3 pt-2">
          <button type="submit" className={primaryButton} disabled={mutation.isPending}>
            {mutation.isPending ? 'Submitting...' : 'Submit report'}
          </button>
          <Link to={homePathForRole(role)} className={secondaryButton}>
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
