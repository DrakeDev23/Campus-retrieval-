import { USE_MOCKS, env } from '../config/env.js';
import { createApiClient } from './client.js';
import { createFetchTransport } from './transport/fetchTransport.js';

function createLazyMockTransport() {
  let transportPromise = null;
  return (request) => {
    transportPromise ??= import('./mock/mockTransport.js').then((m) => m.createMockTransport());
    return transportPromise.then((transport) => transport(request));
  };
}

const transport = USE_MOCKS ? createLazyMockTransport() : createFetchTransport(env.apiBaseUrl);

export const apiClient = createApiClient({ transport });

export { ApiError, isApiError, NETWORK_ERROR_STATUS } from './errors.js';
