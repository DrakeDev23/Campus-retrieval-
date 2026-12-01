import { isClerkAPIResponseError } from '@clerk/clerk-react/errors';

const PARAM_TO_FIELD = {
  identifier: 'identifier',
  password: 'password',
  username: 'studentId',
  email_address: 'email',
  first_name: 'firstName',
  last_name: 'lastName',
  code: 'code',
};

export function readClerkErrors(err) {
  if (!isClerkAPIResponseError(err)) {
    return { fields: {}, form: 'Something went wrong. Check your connection and try again.' };
  }
  const fields = {};
  const formMessages = [];
  for (const e of err.errors) {
    const message = e.longMessage || e.message;
    const field = PARAM_TO_FIELD[e.meta?.paramName];
    if (field && !fields[field]) fields[field] = message;
    else if (!field) formMessages.push(message);
  }
  return { fields, form: formMessages.join(' ') || '' };
}
