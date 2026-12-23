import { apiClient } from '../index.js';
import { foundFromDate } from '../../features/items/searchParams.js';

const itemPath = (itemId) => `/items/${encodeURIComponent(itemId)}`;
const photoPath = (itemId, photoId) => `${itemPath(itemId)}/photos/${encodeURIComponent(photoId)}`;

export function listItems({ keyword, category, location, found, foundFrom, status, hasPendingClaims, sort, page, pageSize }, { signal } = {}) {
  return apiClient.get('/items', {
    query: {
      keyword,
      category,
      location,
      found_from: foundFrom || foundFromDate(found),
      status,
      has_pending_claims: typeof hasPendingClaims === 'boolean' ? String(hasPendingClaims) : undefined,
      sort,
      page,
      page_size: pageSize,
    },
    signal,
    anonymousFallback: true,
  });
}

export function getItem(itemId, { signal } = {}) {
  return apiClient.get(itemPath(itemId), { signal, anonymousFallback: true });
}

export function createItem(fields) {
  return apiClient.post('/items', { json: fields });
}

export function updateItem(itemId, fields) {
  return apiClient.patch(itemPath(itemId), { json: fields });
}

/** `idVerified` is required by the server for a manual handover (resolved): staff confirm they checked the student's physical ID. */
/** Administrator only. Refused (409, reason `open_claims`) while a claim on the item is pending or approved. */
export function deleteItem(itemId) {
  return apiClient.delete(itemPath(itemId));
}

export function updateItemStatus(itemId, { itemStatus, note, idVerified }) {
  return apiClient.patch(`${itemPath(itemId)}/status`, {
    json: { item_status: itemStatus, ...(note ? { note } : {}), ...(idVerified ? { id_verified: true } : {}) },
  });
}

export async function listItemPhotos(itemId, { signal } = {}) {
  const body = await apiClient.get(`${itemPath(itemId)}/photos`, { signal, anonymousFallback: true });
  if (Array.isArray(body)) return body;
  return Array.isArray(body?.items) ? body.items : [];
}

export function getItemPhoto(itemId, photoId, { signal } = {}) {
  return apiClient.get(photoPath(itemId, photoId), { signal, anonymousFallback: true });
}

export function uploadItemPhoto(itemId, file, { isPrimary } = {}) {
  const formData = new FormData();
  formData.append('file', file);
  if (typeof isPrimary === 'boolean') formData.append('is_primary', String(isPrimary));
  return apiClient.post(`${itemPath(itemId)}/photos`, { formData });
}

export function deleteItemPhoto(itemId, photoId) {
  return apiClient.delete(photoPath(itemId, photoId));
}

export function setPrimaryPhoto(itemId, photoId) {
  return apiClient.patch(`${photoPath(itemId, photoId)}/primary`);
}
