import { apiClient } from '../index.js';

export function getFeatures({ signal } = {}) {
  return apiClient.get('/features', { signal });
}
