import { describe, expect, it, vi } from 'vitest';

// The package exposes only the type guard here, so a marker property stands in for Clerk's error class.
vi.mock('@clerk/clerk-react/errors', () => ({ isClerkAPIResponseError: (e) => Boolean(e?.clerkError) }));
const { readClerkErrors } = await import('./clerkErrors');

const clerkError = (...errors) => Object.assign(new Error('clerk'), { clerkError: true, errors });

describe('readClerkErrors', () => {
  it('turns the breached-password error into plain language on the password field', () => {
    const { fields, form } = readClerkErrors(
      clerkError({ code: 'form_password_pwned', message: 'Password has been found in an online data breach.', meta: { paramName: 'password' } }),
    );
    expect(fields.password).toMatch(/appeared in a data breach/i);
    expect(fields.password).toMatch(/choose a different one/i);
    expect(form).toBe('');
  });

  it('explains the length and strength rules', () => {
    expect(readClerkErrors(clerkError({ code: 'form_password_length_too_short', message: 'x', meta: { paramName: 'password' } })).fields.password).toBe('Use at least 15 characters.');
    expect(readClerkErrors(clerkError({ code: 'form_password_not_strong_enough', message: 'x', meta: { paramName: 'password' } })).fields.password).toMatch(/stronger password/i);
  });

  it('points a breached password at sign-in to "Forgot password?"', () => {
    const { form } = readClerkErrors(clerkError({ code: 'form_password_pwned_sign_in', message: 'x' }));
    expect(form).toMatch(/forgot password/i);
  });

  it('does not show Clerk parameter names when the app sent a wrong request', () => {
    const message = 'sign_out_of_other_sessions is not a valid parameter for this request.';
    const { fields, form } = readClerkErrors(clerkError({ code: 'form_param_unknown', message, longMessage: message, meta: { paramName: 'sign_out_of_other_sessions' } }));
    expect(fields).toEqual({});
    expect(form).toMatch(/something went wrong on our side/i);
  });

  it('keeps Clerk\'s own wording for codes it does not know, and a safe message for non-Clerk errors', () => {
    expect(readClerkErrors(clerkError({ code: 'something_else', longMessage: 'Long wording.', message: 'Short.' })).form).toBe('Long wording.');
    expect(readClerkErrors(new Error('network down')).form).toMatch(/something went wrong/i);
  });
});
