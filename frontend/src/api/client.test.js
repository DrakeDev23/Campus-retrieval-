import { describe, expect, it, vi } from 'vitest';
import { createApiClient } from './client.js';
import { NETWORK_ERROR_STATUS } from './errors.js';

describe('api client', () => {
  it('sends the bearer token from the getter and returns the body', async () => {
    const transport = vi.fn().mockResolvedValue({ status: 200, body: { ok: true } });
    const client = createApiClient({ transport });
    client.setTokenGetter(async () => 'tok');
    await expect(client.get('/items', { query: { page: 2 } })).resolves.toEqual({ ok: true });
    expect(transport).toHaveBeenCalledWith(expect.objectContaining({ method: 'GET', path: '/items', token: 'tok', query: { page: 2 } }));
  });

  it('throws ApiError with the server message on non-2xx', async () => {
    const transport = vi.fn().mockResolvedValue({ status: 403, body: { error: { code: 'FORBIDDEN', message: 'No.' } } });
    const client = createApiClient({ transport });
    await expect(client.patch('/x')).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN', message: 'No.' });
  });

  it('retries a public GET without the token when the held session token is rejected', async () => {
    const transport = vi
      .fn()
      .mockResolvedValueOnce({ status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'Expired.' } } })
      .mockResolvedValueOnce({ status: 200, body: { items: [] } });
    const client = createApiClient({ transport });
    client.setTokenGetter(async () => 'expired');
    await expect(client.get('/items', { anonymousFallback: true })).resolves.toEqual({ items: [] });
    expect(transport.mock.calls.map(([request]) => request.token)).toEqual(['expired', null]);
  });

  it('does not retry authenticated endpoints or retry again without a token', async () => {
    const unauthorized = { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'Expired.' } } };
    const transport = vi.fn().mockResolvedValue(unauthorized);
    const client = createApiClient({ transport });
    client.setTokenGetter(async () => 'expired');
    await expect(client.get('/auth/me')).rejects.toMatchObject({ status: 401 });
    expect(transport).toHaveBeenCalledTimes(1);

    transport.mockClear();
    client.setTokenGetter(async () => null);
    await expect(client.get('/items', { anonymousFallback: true })).rejects.toMatchObject({ status: 401 });
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('turns transport failures into a friendly network error but passes aborts through', async () => {
    const client = createApiClient({ transport: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')) });
    await expect(client.get('/x')).rejects.toMatchObject({ status: NETWORK_ERROR_STATUS });
    const abort = Object.assign(new Error('x'), { name: 'AbortError' });
    await expect(createApiClient({ transport: vi.fn().mockRejectedValue(abort) }).get('/x')).rejects.toBe(abort);
  });
});
