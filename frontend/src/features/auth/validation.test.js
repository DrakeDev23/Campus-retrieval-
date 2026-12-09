import { describe, expect, it } from 'vitest';
import { PASSWORD_HINT, PASSWORD_MIN_LENGTH, validateNewPassword, validatePassword, validateStudentId } from './validation';

describe('password rules', () => {
  it('requires 15 characters when choosing a password, and says so', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(15);
    expect(PASSWORD_HINT).toMatch(/at least 15 characters/i);
    expect(PASSWORD_HINT).toMatch(/data breach/i);
    expect(validateNewPassword('')).toMatch(/create a password/i);
    expect(validateNewPassword('a'.repeat(14))).toMatch(/at least 15 characters \(you have 14\)/i);
    expect(validateNewPassword('a'.repeat(15))).toBe('');
    expect(validateNewPassword('correct horse battery staple')).toBe('');
  });

  it('does not apply the length rule when signing in (old passwords must still work)', () => {
    expect(validatePassword('short')).toBe('');
    expect(validatePassword('')).toMatch(/enter your password/i);
  });

  it('still requires a 6 to 10 digit student ID', () => {
    expect(validateStudentId('12345')).not.toBe('');
    expect(validateStudentId('123456')).toBe('');
    expect(validateStudentId('1234567890')).toBe('');
    expect(validateStudentId('12345678901')).not.toBe('');
  });
});
