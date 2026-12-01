import { REPORT_TYPE } from '../../constants/enums';

export function reportCopy(type) {
  const found = type === REPORT_TYPE.FOUND;
  return {
    heading: found ? 'Report a found item' : 'Report a lost item',
    intro: found
      ? 'Tell staff what you found and where. After review it is added to the found-item catalog so the owner can claim it. Please hand the item in at the lost-and-found desk.'
      : 'Describe what you lost. Staff use missing reports to match items that are turned in. A missing report does not appear in the public catalog.',
    location: found ? 'Where did you find it?' : 'Where did you lose it?',
    date: found ? 'Date found' : 'Date lost',
  };
}

export function localToday() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const REPORT_LIMITS = Object.freeze({ title: 255, description: 5000, location: 500 });

export function validateReport(values) {
  const errors = {};
  if (!values.title.trim()) errors.title = 'Enter a short title.';
  else if (values.title.trim().length > REPORT_LIMITS.title) errors.title = `At most ${REPORT_LIMITS.title} characters.`;
  if (!values.description.trim()) errors.description = 'Describe the item.';
  else if (values.description.trim().length > REPORT_LIMITS.description) errors.description = `At most ${REPORT_LIMITS.description} characters.`;
  if (!values.location.trim()) errors.location = 'Enter a location.';
  else if (values.location.trim().length > REPORT_LIMITS.location) errors.location = `At most ${REPORT_LIMITS.location} characters.`;
  if (!values.reported_date) errors.reported_date = 'Pick a date.';
  else if (values.reported_date > localToday()) errors.reported_date = 'The date cannot be in the future.';
  return errors;
}
