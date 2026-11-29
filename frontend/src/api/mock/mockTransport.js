import { dispatch, registerRoutes } from './router.js';
import { authRoutes } from './handlers/auth.js';

registerRoutes(authRoutes);

export function createMockTransport({ latencyMs = 250 } = {}) {
  return async function mockTransport(request) {
    if (latencyMs > 0) await new Promise((resolve) => setTimeout(resolve, latencyMs));
    if (request.signal?.aborted) {
      const err = new Error('Aborted');
      err.name = 'AbortError';
      throw err;
    }
    const result = await dispatch(request);
    return { status: result.status, body: result.body == null ? null : JSON.parse(JSON.stringify(result.body)) };
  };
}
