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

  it('turns transport failures into a friendly network error but passes aborts through', async () => {
    const client = createApiClient({ transport: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')) });
    await expect(client.get('/x')).rejects.toMatchObject({ status: NETWORK_ERROR_STATUS });
    const abort = Object.assign(new Error('x'), { name: 'AbortError' });
    await expect(createApiClient({ transport: vi.fn().mockRejectedValue(abort) }).get('/x')).rejects.toBe(abort);
  });
});
