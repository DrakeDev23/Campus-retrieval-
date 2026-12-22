import { apiClient } from '../index.js';

const claimPath = (claimId) => `/claims/${encodeURIComponent(claimId)}/handover`;

/** Where the claim's pickup QR stands. Only the claimant's response carries `qr_token`. */
export function getHandover(claimId, { signal } = {}) {
  return apiClient.get(claimPath(claimId), { signal });
}

/** Administrator only. Posts the QR in the claim's message thread and revokes any earlier code. */
export function sendHandoverQr(claimId) {
  return apiClient.post(`${claimPath(claimId)}/send`);
}

/** Administrator only. Looks up what a scanned code belongs to. Never releases the item. */
export function scanHandover(token) {
  return apiClient.post('/handover/scan', { json: { token } });
}

/** Administrator only. Releases the item once the student's physical ID was checked. */
export function confirmHandover(claimId, { token, idVerified }) {
  return apiClient.post(`${claimPath(claimId)}/confirm`, { json: { token, id_verified: idVerified } });
}
