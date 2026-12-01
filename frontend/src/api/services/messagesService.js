import { apiClient } from '../index.js';

const messagesPath = (claimId) => `/claims/${encodeURIComponent(claimId)}/messages`;

export function listClaimMessages(claimId, { signal } = {}) {
  return apiClient.get(messagesPath(claimId), { signal });
}

export function sendClaimMessage(claimId, content) {
  return apiClient.post(messagesPath(claimId), { json: { content } });
}
