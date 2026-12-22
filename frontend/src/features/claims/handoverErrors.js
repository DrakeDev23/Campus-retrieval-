import { isApiError } from '../../api';
import { formErrorMessage } from '../../components/ui/formErrors';

/**
 * Handover refusals (expired, replaced or used code, ID not confirmed, conflict of interest) carry a `reason` and a
 * message written for the person at the desk. The generic copy for 400, 403 and 410 would hide it ("You don't have
 * access", "Something went wrong"), so show the server's message whenever the refusal has a reason.
 */
export function handoverErrorMessage(error) {
  if (isApiError(error) && error.details?.reason && error.message) return error.message;
  return formErrorMessage(error);
}
