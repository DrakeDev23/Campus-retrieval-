import React from 'react';
import { CAMPUS_BUILDINGS, ITEM_CATEGORY_LABEL } from '../../constants/catalog';
import Field from '../../components/ui/Field';
import { fieldClass } from '../../components/ui/styles';
import { REPORT_LIMITS, localToday, reportCopy } from './reportForm';

const CATEGORY_OPTIONS = Object.entries(ITEM_CATEGORY_LABEL);

export default function ReportFields({ idPrefix, type, values, errors, onChange, disabled }) {
  const copy = reportCopy(type);
  const set = (name) => (e) => onChange({ [name]: e.target.value });
  const id = (name) => `${idPrefix}-${name}`;
  const aria = (name) => ({ id: id(name), 'aria-invalid': Boolean(errors[name]), 'aria-describedby': `${id(name)}-hint` });

  return (
    <>
      <Field id={id('title')} label="Title" required error={errors.title} hint="e.g. Black backpack with laptop sleeve">
        <input {...aria('title')} type="text" value={values.title} onChange={set('title')} maxLength={REPORT_LIMITS.title} disabled={disabled} className={fieldClass} required />
      </Field>
      <Field
        id={id('description')}
        label="Description"
        required
        error={errors.description}
        hint={`Color, brand, marks, contents. ${values.description.length}/${REPORT_LIMITS.description}`}
      >
        <textarea {...aria('description')} rows={5} value={values.description} onChange={set('description')} maxLength={REPORT_LIMITS.description} disabled={disabled} className={fieldClass} required />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={id('location')} label={copy.location} required error={errors.location} hint="Pick a building and add the room or spot.">
          <input {...aria('location')} type="text" list={id('buildings')} value={values.location} onChange={set('location')} maxLength={REPORT_LIMITS.location} disabled={disabled} className={fieldClass} required />
          <datalist id={id('buildings')}>
            {CAMPUS_BUILDINGS.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
        </Field>
        <Field id={id('reported_date')} label={copy.date} required error={errors.reported_date}>
          <input {...aria('reported_date')} type="date" value={values.reported_date} max={localToday()} onChange={set('reported_date')} disabled={disabled} className={fieldClass} required />
        </Field>
      </div>
      <Field id={id('category')} label="Category" error={errors.category} hint="Optional. Staff can change it during review.">
        <select {...aria('category')} value={values.category} onChange={set('category')} disabled={disabled} className={fieldClass}>
          <option value="">Not sure</option>
          {CATEGORY_OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
          {values.category && !ITEM_CATEGORY_LABEL[values.category] && <option value={values.category}>{values.category}</option>}
        </select>
      </Field>
    </>
  );
}
