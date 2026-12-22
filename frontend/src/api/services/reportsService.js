import { apiClient } from '../index.js';

const reportPath = (reportId) => `/reports/${encodeURIComponent(reportId)}`;

export function createReport({ reportType, title, description, location, reportedDate, category, photo }) {
  const formData = new FormData();
  formData.append('report_type', reportType);
  formData.append('title', title);
  formData.append('description', description);
  formData.append('location', location);
  formData.append('reported_date', reportedDate);
  if (category) formData.append('category', category);
  if (photo) formData.append('photo', photo);
  return apiClient.post('/reports', { formData });
}

export function listReports({ status, reportType, page, pageSize } = {}, { signal } = {}) {
  return apiClient.get('/reports', {
    query: { status, report_type: reportType, page, page_size: pageSize },
    signal,
  });
}

export function getReport(reportId, { signal } = {}) {
  return apiClient.get(reportPath(reportId), { signal });
}

export function updateReport(reportId, fields) {
  return apiClient.patch(reportPath(reportId), { json: fields });
}

export function cancelReport(reportId) {
  return apiClient.patch(`${reportPath(reportId)}/cancel`);
}

export function uploadReportPhoto(reportId, file, { isPrimary } = {}) {
  const formData = new FormData();
  formData.append('file', file);
  if (typeof isPrimary === 'boolean') formData.append('is_primary', String(isPrimary));
  return apiClient.post(`${reportPath(reportId)}/photos`, { formData });
}

export function deleteReportPhoto(reportId, photoId) {
  return apiClient.delete(`${reportPath(reportId)}/photos/${encodeURIComponent(photoId)}`);
}

export function reviewReport(reportId, { decision, reviewNote, category }) {
  return apiClient.patch(`${reportPath(reportId)}/review`, {
    json: {
      decision,
      ...(reviewNote ? { review_note: reviewNote } : {}),
      ...(category ? { category } : {}),
    },
  });
}
