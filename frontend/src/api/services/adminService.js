import { apiClient } from '../index.js';

const BASE = '/admin/administrators';

/** `{ administrators: [...], invitations: [...] }` (administrators only). */
export function listAdministrators({ signal } = {}) {
  return apiClient.get(BASE, { signal });
}

/** Invite a new address, or promote the existing account with it. Resolves to `{ outcome, email_sent, ... }`. */
export function addAdministrator({ firstName, lastName, email }) {
  return apiClient.post(BASE, { json: { first_name: firstName, last_name: lastName, email } });
}

/** `action` is 'deactivate', 'reactivate' or 'demote'. A 409 means it would leave no active administrator. */
export function changeAdministrator(userId, action) {
  return apiClient.patch(`${BASE}/${encodeURIComponent(userId)}`, { json: { action } });
}

export function revokeAdministratorInvitation(invitationId) {
  return apiClient.delete(`${BASE}/invitations/${encodeURIComponent(invitationId)}`);
}
