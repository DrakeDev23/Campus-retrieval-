import { apiClient } from '../index.js';

export function getCurrentUser({ signal } = {}) {
  return apiClient.get('/auth/me', { signal });
}
