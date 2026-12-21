import { apiClient } from '../index.js';

const pinPath = (claimId) => `/claims/${encodeURIComponent(claimId)}/pickup-pin`;

export function getPickupPinStatus(claimId, { signal } = {}) {
  return apiClient.get(pinPath(claimId), { signal });
}

/** Claimant only. The response holds the PIN once; it cannot be fetched again. */
export function issuePickupPin(claimId) {
  return apiClient.post(pinPath(claimId));
}

/** Administrator only. The PIN is validated by the backend, never in the browser. */
export function verifyPickupPin(claimId, pin) {
  return apiClient.post(`${pinPath(claimId)}/verify`, { json: { pin } });
}
