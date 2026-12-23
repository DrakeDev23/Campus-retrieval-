import { apiClient } from '../index.js';

const path = (id) => `/lost-items/${encodeURIComponent(id)}`;

const listQuery = ({ keyword, category, status, dateFrom, dateTo, reporterId, page, pageSize }) => ({
  keyword: keyword || undefined,
  category: category || undefined,
  status: status || undefined,
  date_from: dateFrom || undefined,
  date_to: dateTo || undefined,
  reporter_id: reporterId || undefined,
  page,
  page_size: pageSize,
});

/** Students: other students' open and potential-match reports. Administrators: every report. */
export function listLostItems(params = {}, { signal } = {}) {
  return apiClient.get('/lost-items', { query: listQuery(params), signal, anonymousFallback: true });
}

/** The signed-in student's own reports, in every status. */
export function listMyLostItems(params = {}, { signal } = {}) {
  return apiClient.get('/lost-items/mine', { query: listQuery(params), signal });
}

export function getLostItem(id, { signal } = {}) {
  return apiClient.get(path(id), { signal, anonymousFallback: true });
}

export function createLostItem({ title, category, description, lastKnownLocation, dateLost, identifyingDetails, photo }) {
  const formData = new FormData();
  formData.append('title', title);
  formData.append('category', category);
  formData.append('description', description);
  formData.append('last_known_location', lastKnownLocation);
  formData.append('date_lost', dateLost);
  if (identifyingDetails) formData.append('identifying_details', identifyingDetails);
  if (photo) formData.append('photo', photo);
  return apiClient.post('/lost-items', { formData });
}

export function updateLostItem(id, fields) {
  return apiClient.patch(path(id), { json: fields });
}

export function closeLostItem(id) {
  return apiClient.patch(`${path(id)}/close`);
}

export function replaceLostItemPhoto(id, file) {
  const formData = new FormData();
  formData.append('file', file);
  return apiClient.post(`${path(id)}/photo`, { formData });
}

export function removeLostItemPhoto(id) {
  return apiClient.delete(`${path(id)}/photo`);
}

/** Administrators. `matchedItemId` is required for potential_match, `note` for recovered. */
export function setLostItemStatus(id, { status, matchedItemId, note }) {
  return apiClient.patch(`${path(id)}/status`, {
    json: { status, ...(matchedItemId ? { matched_item_id: matchedItemId } : {}), ...(note ? { note } : {}) },
  });
}

export function listLostItemMessages(id, { signal, before } = {}) {
  return apiClient.get(`${path(id)}/messages`, { signal, ...(before && { query: { before } }) });
}

export function sendLostItemMessage(id, content) {
  return apiClient.post(`${path(id)}/messages`, { json: { content } });
}
