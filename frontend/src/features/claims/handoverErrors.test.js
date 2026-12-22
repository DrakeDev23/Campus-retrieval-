import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/errors';
import { handoverErrorMessage } from './handoverErrors';

describe('handoverErrorMessage', () => {
  it.each([400, 403, 409, 410, 422])('shows the server message for a %s refusal that has a reason', (status) => {
    expect(handoverErrorMessage(new ApiError({ status, message: 'Written for the desk.', details: { reason: 'expired' } }))).toBe('Written for the desk.');
  });

  it('keeps the generic copy for errors without a reason, so unexpected server text is not shown', () => {
    expect(handoverErrorMessage(new ApiError({ status: 403, message: 'internal detail' }))).toMatch(/permission/);
    expect(handoverErrorMessage(new ApiError({ status: 500, message: 'stack trace' }))).toMatch(/Try again later/);
    expect(handoverErrorMessage(null)).toBeNull();
  });
});
