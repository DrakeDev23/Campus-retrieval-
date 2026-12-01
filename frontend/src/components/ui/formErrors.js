import { describeError } from '../feedback/ErrorState';

export function fieldErrorsFrom(error) {
  const fields = error?.status === 422 && Array.isArray(error.details?.fields) ? error.details.fields : [];
  return Object.fromEntries(fields.filter((f) => f.field).map((f) => [f.field, f.message]));
}

export function formErrorMessage(error) {
  if (!error) return null;
  const { title, message } = describeError(error);
  return message || title;
}
