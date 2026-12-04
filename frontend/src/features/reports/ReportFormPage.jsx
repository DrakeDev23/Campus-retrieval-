import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createReport } from '../../api/services/reportsService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { REPORT_TYPE } from '../../constants/enums';
import { homePathForRole } from '../../auth/guards';
import { reportDetailPath } from '../../routes/paths';
import FormError from '../../components/ui/FormError';
import PhotoPicker from '../../components/ui/PhotoPicker';
import { fieldErrorsFrom } from '../../components/ui/formErrors';
import { cardPadded, linkClass, primaryButton, secondaryButton } from '../../components/ui/styles';
import ReportFields from './ReportFields';
import { localToday, reportCopy, validateReport } from './reportForm';

const TYPES = [
  { value: REPORT_TYPE.MISSING, label: 'I lost something' },
  { value: REPORT_TYPE.FOUND, label: 'I found something' },
];

export default function ReportFormPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { role } = useCurrentUser();
  const type = searchParams.get('type') === REPORT_TYPE.FOUND ? REPORT_TYPE.FOUND : REPORT_TYPE.MISSING;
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
    onError: (error) => setErrors(fieldErrorsFrom(error)),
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
        <fieldset>
          <legend className="block text-xs font-semibold text-slate-600 mb-2">Report type</legend>
          <div className="inline-flex rounded-lg border border-slate-300 p-1 bg-slate-50">
            {TYPES.map((t) => (
              <label
                key={t.value}
                className={`cursor-pointer px-3 py-1.5 rounded-md text-sm font-semibold focus-within:ring-2 focus-within:ring-blue-500 ${
                  type === t.value ? 'bg-white shadow-sm text-blue-700' : 'text-slate-600'
                }`}
              >
                <input
                  type="radio"
                  name="report_type"
                  value={t.value}
                  checked={type === t.value}
                  onChange={() => setSearchParams({ type: t.value }, { replace: true })}
                  className="sr-only"
                  disabled={mutation.isPending}
                />
                {t.label}
              </label>
            ))}
          </div>
        </fieldset>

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
