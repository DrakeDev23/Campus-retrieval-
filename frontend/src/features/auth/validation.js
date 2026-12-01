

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

export function validateConfirmPassword(password, confirm) {
  if (!confirm) return 'Confirm your password.';
  return password === confirm ? '' : 'Passwords do not match.';
}

export function validateCode(value) {
  const v = value.trim();
  if (!v) return 'Enter the code from your email.';
  return /^\d{6}$/.test(v) ? '' : 'The code is 6 digits.';
}
