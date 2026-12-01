import { ITEM_CATEGORY } from '../../constants/catalog';

export const ITEM_LIMITS = Object.freeze({ title: 255, description: 5000, location: 500 });

export const emptyItem = () => ({
  title: '',
  category: ITEM_CATEGORY.OTHER,
  description: '',
  location_found_or_lost: '',
  found_date: '',
  lost_date: '',
});

export const itemToValues = (item) => ({
  title: item.title || '',
  category: item.category || ITEM_CATEGORY.OTHER,
  description: item.description || '',
  location_found_or_lost: item.location_found_or_lost || '',
  found_date: item.found_date || '',
  lost_date: item.lost_date || '',
});

export function validateItem(values) {
  const errors = {};
  if (!values.title.trim()) errors.title = 'Enter a title.';
  if (!values.category) errors.category = 'Pick a category.';
  if (!values.location_found_or_lost.trim()) errors.location_found_or_lost = 'Enter where the item was found.';
  return errors;
}

export function itemPayload(values, { forCreate }) {
  const body = {
    title: values.title.trim(),
    category: values.category,
    description: values.description.trim() || null,
    location_found_or_lost: values.location_found_or_lost.trim(),
    found_date: values.found_date || null,
  };
  if (!forCreate) body.lost_date = values.lost_date || null;
  if (forCreate) {
    for (const key of ['description', 'found_date']) if (body[key] === null) delete body[key];
  }
  return body;
}

export function changedFields(item, values) {
  const next = itemPayload(values, { forCreate: false });
  const current = itemPayload(itemToValues(item), { forCreate: false });
  return Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== current[key]));
}
