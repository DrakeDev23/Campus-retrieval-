import React from 'react';
import { CAMPUS_BUILDINGS, ITEM_CATEGORY_LABEL, categoryLabel } from '../../constants/catalog';
import Field from '../../components/ui/Field';
import { fieldClass } from '../../components/ui/styles';
import { localToday } from '../reports/reportForm';
import { ITEM_LIMITS } from './itemForm';

export default function ItemFields({ idPrefix, values, errors, onChange, disabled, showLostDate = false }) {
  const set = (name) => (e) => onChange({ [name]: e.target.value });
  const id = (name) => `${idPrefix}-${name}`;
  const aria = (name) => ({ id: id(name), 'aria-invalid': Boolean(errors[name]), 'aria-describedby': `${id(name)}-hint`, disabled });
  const categories = Object.entries(ITEM_CATEGORY_LABEL);
  if (values.category && !ITEM_CATEGORY_LABEL[values.category]) categories.push([values.category, categoryLabel(values.category)]);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
        <Field id={id('title')} label="Title" required error={errors.title}>
          <input {...aria('title')} value={values.title} onChange={set('title')} maxLength={ITEM_LIMITS.title} className={fieldClass} required />
        </Field>
        <Field id={id('category')} label="Category" required error={errors.category}>
          <select {...aria('category')} value={values.category} onChange={set('category')} className={fieldClass} required>
            {categories.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field id={id('description')} label="Description" error={errors.description} hint="Visible to students. Leave out details only the owner should know.">
        <textarea {...aria('description')} rows={4} value={values.description} onChange={set('description')} maxLength={ITEM_LIMITS.description} className={fieldClass} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-3">
          <Field id={id('location_found_or_lost')} label="Found at" required error={errors.location_found_or_lost} hint="Building, then room or spot.">
            <input
              {...aria('location_found_or_lost')}
              list={id('buildings')}
              value={values.location_found_or_lost}
              onChange={set('location_found_or_lost')}
              maxLength={ITEM_LIMITS.location}
              className={fieldClass}
              required
            />
            <datalist id={id('buildings')}>
              {CAMPUS_BUILDINGS.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </Field>
        </div>
        <Field id={id('found_date')} label="Found on" error={errors.found_date}>
          <input {...aria('found_date')} type="date" max={localToday()} value={values.found_date} onChange={set('found_date')} className={fieldClass} />
        </Field>
        {showLostDate && (
          <Field id={id('lost_date')} label="Lost on" error={errors.lost_date} hint="If the owner told you.">
            <input {...aria('lost_date')} type="date" max={localToday()} value={values.lost_date} onChange={set('lost_date')} className={fieldClass} />
          </Field>
        )}
      </div>
    </>
  );
}
