import React from 'react';
import { CAMPUS_BUILDINGS, ITEM_CATEGORY_LABEL } from '../../constants/catalog';
import Field from '../../components/ui/Field';
import { fieldClass } from '../../components/ui/styles';
import { LOST_LIMITS, localToday } from './lostItemForm';

const CATEGORY_OPTIONS = Object.entries(ITEM_CATEGORY_LABEL);

export default function LostItemFields({ idPrefix, values, errors, onChange, disabled }) {
  const set = (name) => (e) => onChange({ [name]: e.target.value });
  const id = (name) => `${idPrefix}-${name}`;
  const aria = (name) => ({ id: id(name), 'aria-invalid': Boolean(errors[name]), 'aria-describedby': `${id(name)}-hint` });

  return (
    <>
      <Field id={id('title')} label="Item name" required error={errors.title} hint="e.g. Black backpack with laptop sleeve">
        <input {...aria('title')} type="text" value={values.title} onChange={set('title')} maxLength={LOST_LIMITS.title} disabled={disabled} className={fieldClass} required />
      </Field>
      <Field id={id('category')} label="Category" required error={errors.category}>
        <select {...aria('category')} value={values.category} onChange={set('category')} disabled={disabled} className={fieldClass} required>
          <option value="">Choose a category</option>
          {CATEGORY_OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
          {values.category && !ITEM_CATEGORY_LABEL[values.category] && <option value={values.category}>{values.category}</option>}
        </select>
      </Field>
      <Field
        id={id('description')}
        label="Description"
        required
        error={errors.description}
        hint={`Color, brand, size, condition. Other students can read this. ${values.description.length}/${LOST_LIMITS.description}`}
      >
        <textarea {...aria('description')} rows={4} value={values.description} onChange={set('description')} maxLength={LOST_LIMITS.description} disabled={disabled} className={fieldClass} required />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={id('last_known_location')} label="Last known location" required error={errors.last_known_location} hint="Pick a building and add the room or spot.">
          <input
            {...aria('last_known_location')}
            type="text"
            list={id('buildings')}
            value={values.last_known_location}
            onChange={set('last_known_location')}
            maxLength={LOST_LIMITS.location}
            disabled={disabled}
            className={fieldClass}
            required
          />
          <datalist id={id('buildings')}>
            {CAMPUS_BUILDINGS.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
        </Field>
        <Field id={id('date_lost')} label="Date lost" required error={errors.date_lost}>
          <input {...aria('date_lost')} type="date" value={values.date_lost} max={localToday()} onChange={set('date_lost')} disabled={disabled} className={fieldClass} required />
        </Field>
      </div>
      <Field
        id={id('identifying_details')}
        label="Additional identifying details (optional)"
        error={errors.identifying_details}
        hint={`Serial number, stickers, scratches, contents. Only you and campus staff can see this. ${values.identifying_details.length}/${LOST_LIMITS.details}`}
      >
        <textarea {...aria('identifying_details')} rows={3} value={values.identifying_details} onChange={set('identifying_details')} maxLength={LOST_LIMITS.details} disabled={disabled} className={fieldClass} />
      </Field>
    </>
  );
}
