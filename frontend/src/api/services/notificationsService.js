import { apiClient } from '../index.js';

export function listNotifications({ signal } = {}) {
  return apiClient.get('/notifications', { signal });
}
