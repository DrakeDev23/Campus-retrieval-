import { apiClient } from '../index.js';

const claimPath = (claimId) => `/claims/${encodeURIComponent(claimId)}`;

export function createClaim({ itemId, claimMessage }) {
  return apiClient.post('/claims', { json: { item_id: itemId, claim_message: claimMessage } });
}

export function getClaim(claimId, { signal } = {}) {
  return apiClient.get(claimPath(claimId), { signal });
}

export function withdrawClaim(claimId) {
  return apiClient.patch(`${claimPath(claimId)}/withdraw`);
}

export function reviewClaim(claimId, { decision, reviewNote }) {
  return apiClient.patch(`${claimPath(claimId)}/review`, {
    json: { decision, ...(reviewNote ? { review_note: reviewNote } : {}) },
  });
}

export function getClaimHistory(claimId, { signal } = {}) {
  return apiClient.get(`${claimPath(claimId)}/status-history`, { signal });
}

export function listItemClaims(itemId, { signal } = {}) {
  return apiClient.get(`/items/${encodeURIComponent(itemId)}/claims`, { signal });
}
