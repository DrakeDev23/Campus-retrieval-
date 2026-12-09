

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const STUDENT_ID_RE = /^\d{6,10}$/;
export const STUDENT_ID_HINT = 'Your 6–10 digit university student ID.';

export function validateStudentId(value) {
  const v = value.trim();
  if (!v) return 'Enter your student ID.';
  if (!STUDENT_ID_RE.test(v)) return 'Student ID must be 6–10 digits.';
  return '';
}

export function validateEmail(value) {
  const v = value.trim();
  if (!v) return 'Enter your email address.';
  if (!EMAIL_RE.test(v)) return 'Enter a valid email address.';
  return '';
}

export function validateIdentifier(value) {
  const v = value.trim();
  if (!v) return 'Enter your student ID or email.';
  return v.includes('@') ? validateEmail(v) : validateStudentId(v);
}

export const validateRequired = (value, message) => (value.trim() ? '' : message);
export const validatePassword = (value) => (value ? '' : 'Enter your password.');

// Clerk is configured to require at least 15 characters and rejects passwords found in a data breach
// (the breach check can only be done by Clerk, so that error is mapped in clerkErrors.js).
export const PASSWORD_MIN_LENGTH = 15;
export const PASSWORD_HINT = `At least ${PASSWORD_MIN_LENGTH} characters. Passwords found in a data breach are not accepted.`;

/** For choosing a new password (register, invitation, reset). Sign-in only checks that something was typed. */
export function validateNewPassword(value) {
  if (!value) return 'Create a password.';
  if (value.length < PASSWORD_MIN_LENGTH) return `Use at least ${PASSWORD_MIN_LENGTH} characters (you have ${value.length}).`;
  return '';
}

export function validateConfirmPassword(password, confirm) {
  if (!confirm) return 'Confirm your password.';
  return password === confirm ? '' : 'Passwords do not match.';
}

export function validateCode(value) {
  const v = value.trim();
  if (!v) return 'Enter the code from your email.';
  return /^\d{6}$/.test(v) ? '' : 'The code is 6 digits.';
}
