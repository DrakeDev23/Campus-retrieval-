import { dispatch, registerRoutes } from './router.js';
import { authRoutes } from './handlers/auth.js';
import { claimRoutes } from './handlers/claims.js';
import { itemRoutes } from './handlers/items.js';
import { messageRoutes } from './handlers/messages.js';
import { qrRoutes } from './handlers/qr.js';
import { reportRoutes } from './handlers/reports.js';
import { userRoutes } from './handlers/users.js';

registerRoutes(authRoutes);
registerRoutes(userRoutes);
registerRoutes(itemRoutes);
registerRoutes(reportRoutes);
registerRoutes(claimRoutes);
registerRoutes(messageRoutes);
registerRoutes(qrRoutes);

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
