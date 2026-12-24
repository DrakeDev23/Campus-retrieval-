import { isClerkAPIResponseError } from '@clerk/clerk-react/errors';

const PARAM_TO_FIELD = {
  identifier: 'identifier',
  password: 'password',
  username: 'studentId',
  email_address: 'email',
  first_name: 'firstName',
  last_name: 'lastName',
  code: 'code',
  current_password: 'currentPassword',
  new_password: 'newPassword',
};

// Clerk's own wording is technical ("Passwords must be 15 characters or more"). These replace it for
// the cases people actually hit. Keyed by Clerk's error code.
const FRIENDLY = {
  form_password_pwned: 'This password has appeared in a data breach, so it is not safe to use. Choose a different one.',
  form_password_pwned_sign_in: 'This password has appeared in a data breach. Use "Forgot password?" to choose a new one.',
  form_password_length_too_short: 'Use at least 15 characters.',
  form_password_not_strong_enough: 'Choose a stronger password: longer, and not a common word or pattern.',
  form_code_incorrect: 'That code is not correct. Check it and try again.',
  verification_expired: 'That code has expired. Request a new one.',
  verification_failed: 'That code could not be verified. Request a new one.',
  too_many_requests: 'Too many attempts. Wait a minute and try again.',
  form_password_incorrect: 'Your current password is not correct.',
  form_password_validation_failed: 'Your current password is not correct.',
  session_exists: 'You are already signed in. Reload the page to continue.',
  // A request this app built wrongly: nothing the user typed, so Clerk's parameter names are not shown.
  form_param_unknown: 'Something went wrong on our side. Try again later.',
  session_reverification_required: 'For your security, sign out and sign in again, then change your password.',
};

export function friendlyClerkMessage(code, fallback) {
  return FRIENDLY[code] || fallback;
}

export function readClerkErrors(err) {
  if (!isClerkAPIResponseError(err)) {
    return { fields: {}, form: 'Something went wrong. Check your connection and try again.' };
  }
  const fields = {};
  const formMessages = [];
  for (const e of err.errors) {
    const message = friendlyClerkMessage(e.code, e.longMessage || e.message);
    const field = PARAM_TO_FIELD[e.meta?.paramName];
    if (field && !fields[field]) fields[field] = message;
    else if (!field) formMessages.push(message);
  }
  return { fields, form: formMessages.join(' ') || '' };
}
