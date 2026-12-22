import { localToday } from '../reports/reportForm';

export { localToday };

export const LOST_LIMITS = Object.freeze({ title: 255, description: 5000, location: 500, details: 2000 });

export const emptyLostItem = () => ({
  title: '',
  category: '',
  description: '',
  last_known_location: '',
  date_lost: localToday(),
  identifying_details: '',
});

/** Same rules as the API (LostItemFields): the server stays the authority, this only saves a round trip. */
export function validateLostItem(values) {
  const errors = {};
  const title = values.title.trim();
  const description = values.description.trim();
  const location = values.last_known_location.trim();
  const details = values.identifying_details.trim();
  if (!title) errors.title = 'Enter a short name for the item.';
  else if (title.length > LOST_LIMITS.title) errors.title = `At most ${LOST_LIMITS.title} characters.`;
  if (!values.category) errors.category = 'Choose a category.';
  if (!description) errors.description = 'Describe the item.';
  else if (description.length > LOST_LIMITS.description) errors.description = `At most ${LOST_LIMITS.description} characters.`;
  if (!location) errors.last_known_location = 'Enter where you last had it.';
  else if (location.length > LOST_LIMITS.location) errors.last_known_location = `At most ${LOST_LIMITS.location} characters.`;
  if (!values.date_lost) errors.date_lost = 'Pick a date.';
  else if (values.date_lost > localToday()) errors.date_lost = 'The date cannot be in the future.';
  if (details.length > LOST_LIMITS.details) errors.identifying_details = `At most ${LOST_LIMITS.details} characters.`;
  return errors;
}

export const editableLostItem = (report) => ({
  title: report.title,
  category: report.category,
  description: report.description,
  last_known_location: report.last_known_location,
  date_lost: report.date_lost,
  identifying_details: report.identifying_details || '',
});

/** Only the fields that changed, trimmed. Cleared identifying details are sent as null. */
export function lostItemChanges(original, values) {
  const changes = {};
  for (const [key, value] of Object.entries(values)) {
    const next = key === 'date_lost' || key === 'category' ? value : value.trim();
    if (next === original[key]) continue;
    changes[key] = key === 'identifying_details' && !next ? null : next;
  }
  return changes;
}
