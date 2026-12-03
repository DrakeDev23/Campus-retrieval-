import { describe, expect, it } from 'vitest';
import { ApiError, toApiError } from './errors.js';

describe('toApiError', () => {
  it('reads the backend error envelope', () => {
    const err = toApiError(409, { error: { code: 'CONFLICT', message: 'Already claimed.', details: { x: 1 } } });
    expect(err).toBeInstanceOf(ApiError);
    expect([err.status, err.code, err.message, err.details]).toEqual([409, 'CONFLICT', 'Already claimed.', { x: 1 }]);
  });

  it('falls back for FastAPI default errors and empty bodies', () => {
    expect(toApiError(404, { detail: 'Not Found' }).message).toBe('Not Found');
    expect(toApiError(422, { detail: [{ msg: 'bad' }] }).message).toBe('The request could not be processed.');
    expect(toApiError(502, null).message).toBe('Request failed with status 502');
  });
});
