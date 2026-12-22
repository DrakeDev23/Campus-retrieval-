import { apiClient } from '../index.js';

const messagesPath = (claimId) => `/claims/${encodeURIComponent(claimId)}/messages`;

/** The newest messages (at most MESSAGE_WINDOW), or with `before` the ones just older than that message. */
export function listClaimMessages(claimId, { signal, before } = {}) {
  return apiClient.get(messagesPath(claimId), { signal, ...(before && { query: { before } }) });
}

export function sendClaimMessage(claimId, content) {
  return apiClient.post(messagesPath(claimId), { json: { content } });
}
