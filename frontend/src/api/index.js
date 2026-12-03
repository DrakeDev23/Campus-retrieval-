import { env } from '../config/env.js';
import { createApiClient } from './client.js';
import { createFetchTransport } from './transport/fetchTransport.js';

export const apiClient = createApiClient({ transport: createFetchTransport(env.apiBaseUrl) });

export { ApiError, isApiError, NETWORK_ERROR_STATUS } from './errors.js';
