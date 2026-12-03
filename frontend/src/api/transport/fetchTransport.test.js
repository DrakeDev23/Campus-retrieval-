import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFetchTransport } from './fetchTransport.js';

const respond = (status, body) => new Response(body === null ? null : JSON.stringify(body), { status });

afterEach(() => vi.unstubAllGlobals());

describe('fetch transport', () => {
  it('builds the URL, drops empty query values and sends JSON with the token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(200, { a: 1 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await createFetchTransport('/api/v1')({
      method: 'POST',
      path: '/claims',
      query: { page: 2, keyword: '', category: undefined },
      json: { item_id: 'x' },
      token: 'tok',
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url.pathname + url.search).toBe('/api/v1/claims?page=2');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok', 'Content-Type': 'application/json' });
    expect(init.body).toBe('{"item_id":"x"}');
    expect(result).toEqual({ status: 200, body: { a: 1 } });
  });

  it('does not set Content-Type for multipart bodies so the browser adds the boundary', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(201, { id: 1 }));
    vi.stubGlobal('fetch', fetchMock);
    await createFetchTransport('/api/v1')({ method: 'POST', path: '/reports', formData: new FormData() });
    expect(fetchMock.mock.calls[0][1].headers['Content-Type']).toBeUndefined();
  });

  it('handles 204 and non-JSON error bodies', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 204 }))
        .mockResolvedValueOnce(new Response('<html>', { status: 502 })),
    );
    const transport = createFetchTransport('/api/v1');
    expect(await transport({ method: 'DELETE', path: '/users/me' })).toEqual({ status: 204, body: null });
    expect(await transport({ method: 'GET', path: '/items' })).toEqual({ status: 502, body: null });
  });
});
