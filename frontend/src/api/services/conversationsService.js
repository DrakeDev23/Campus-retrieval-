import { apiClient } from '../index.js';

export function listConversations({ page, pageSize } = {}, { signal } = {}) {
  return apiClient.get('/conversations', { query: { page, page_size: pageSize }, signal });
}
