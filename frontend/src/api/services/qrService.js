import { apiClient } from '../index.js';

export function getClaimQr(claimId, { signal } = {}) {
  return apiClient.get(`/claims/${encodeURIComponent(claimId)}/qr`, { signal });
}
