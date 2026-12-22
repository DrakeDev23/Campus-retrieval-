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

export const DUPLICATE_FLASH = 'You had already submitted this report, so it was not sent again. This is the one we received.';

/** The id of the report that already exists, if the server refused this one as a repeat (a retry after a lost response). */
export const duplicateOf = (error) => (error?.details?.reason === 'duplicate_submission' ? error.details.resource_id : null);
