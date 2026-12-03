import { apiClient } from '../index.js';

export function getMe({ signal } = {}) {
  return apiClient.get('/users/me', { signal });
}

export function updateMe({ firstName, lastName }) {
  const json = {};
  if (firstName !== undefined) json.first_name = firstName;
  if (lastName !== undefined) json.last_name = lastName;
  return apiClient.patch('/users/me', { json });
}

export function listUsers({ role, page, pageSize } = {}, { signal } = {}) {
  return apiClient.get('/users', { query: { role, page, page_size: pageSize }, signal });
}

export function setUserActive(userId, isActive) {
  return apiClient.patch(`/users/${encodeURIComponent(userId)}/status`, { json: { is_active: isActive } });
}

export function deleteMyAccount() {
  return apiClient.delete('/users/me');
}

export function listMyReports({ status, page, pageSize } = {}, { signal } = {}) {
  return apiClient.get('/users/me/reports', { query: { status, page, page_size: pageSize }, signal });
}

export function listMyClaims({ status, page, pageSize } = {}, { signal } = {}) {
  return apiClient.get('/users/me/claims', { query: { status, page, page_size: pageSize }, signal });
}
