import { REPORT_STATUS, REPORT_TYPE, REVIEW_DECISION } from '../../../constants/enums.js';
import { db } from '../db.js';
import { conflict, created, ok } from '../http.js';
import {
  addPhoto,
  adminOnly,
  anyRole,
  isAdmin,
  isUpload,
  newId,
  nowIso,
  paginate,
  parsePaging,
  queryEnum,
  readFormBool,
  resourceForbidden,
  resourceNotFound,
  sortPhotos,
  toPhoto,
  toUserSummary,
  validateBody,
  validateUpload,
} from '../util.js';
import { createItemRow } from './items.js';

const DEFAULT_CATEGORY = 'other';

const REPORT_FIELDS = {
  title: { type: 'text', min: 1, max: 255 },
  description: { type: 'text', min: 1, max: 5000 },
  location: { type: 'text', min: 1, max: 500 },
  reported_date: { type: 'date', notFuture: true },
  category: { type: 'category', nullable: true },
};

export function toReport(report, viewer) {
  const photos = sortPhotos(db.tables.item_photos.filter((p) => p.report_id === report.id)).map(toPhoto);
  const base = {
    id: report.id,
    user_id: report.user_id,
    item_id: report.item_id,
    report_type: report.report_type,
    report_status: report.report_status,
    title: report.title,
    description: report.description,
    location: report.location,
    reported_date: report.reported_date,
    category: report.category,
    created_at: report.created_at,
    reviewed_at: report.reviewed_at,
    photos,
  };
  if (!isAdmin(viewer)) return base;
  return {
    ...base,
    reviewed_by_user_id: report.reviewed_by_user_id,
    review_note: report.review_note,
    reporter: toUserSummary(db.tables.users.find((u) => u.id === report.user_id)),
  };
}

function loadReport(reportId) {
  const report = db.tables.item_reports.find((r) => r.id === reportId && !r.deleted_at);
  if (!report) throw resourceNotFound('report', reportId);
  return report;
}

function reportFor(user, reportId) {
  const report = loadReport(reportId);
  if (!isAdmin(user) && report.user_id !== user.id) throw resourceForbidden('report', reportId);
  return report;
}

function requirePending(report, action) {
  if (report.report_status !== REPORT_STATUS.PENDING_REVIEW) {
    throw conflict(`Only reports pending review can be ${action} (this one is ${report.report_status}).`);
  }
}

function formFields(formData) {
  const body = {};
  for (const name of ['report_type', 'title', 'description', 'location', 'reported_date', 'category']) {
    const value = formData?.get?.(name);
    if (value !== null && value !== undefined && value !== '') body[name] = value;
  }
  return body;
}

function submitReport({ formData, user }) {
  const fields = validateBody(formFields(formData), {
    report_type: { type: 'enum', values: Object.values(REPORT_TYPE), required: true },
    title: { ...REPORT_FIELDS.title, required: true },
    description: { ...REPORT_FIELDS.description, required: true },
    location: { ...REPORT_FIELDS.location, required: true },
    reported_date: { ...REPORT_FIELDS.reported_date, required: true },
    category: REPORT_FIELDS.category,
  });
  const upload = formData?.get?.('photo');
  const photo = isUpload(upload) && (upload.size > 0 || upload.name) ? validateUpload(upload, 'photo') : null;

  const now = nowIso();
  const report = {
    id: newId(),
    user_id: user.id,
    item_id: null,
    report_status: REPORT_STATUS.PENDING_REVIEW,
    category: null,
    ...fields,
    created_at: now,
    updated_at: now,
    reviewed_by_user_id: null,
    reviewed_at: null,
    review_note: null,
    deleted_at: null,
  };
  db.tables.item_reports.push(report);
  if (photo) addPhoto(db.tables.item_photos, photo, { reportId: report.id });
  db.persist();
  return created(toReport(report, user));
}

function reportQueue({ query, user }) {
  const paging = parsePaging(query);
  const status = queryEnum(query, 'status', Object.values(REPORT_STATUS));
  const type = queryEnum(query, 'report_type', Object.values(REPORT_TYPE));
  const rows = db.tables.item_reports.filter(
    (r) => !r.deleted_at && (!status || r.report_status === status) && (!type || r.report_type === type),
  );
  const dir = status === REPORT_STATUS.PENDING_REVIEW ? 1 : -1;
  rows.sort((a, b) => dir * a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  return ok(paginate(rows, paging, (r) => toReport(r, user)));
}

function updateReport({ params, json, user }) {
  const fields = validateBody(json, REPORT_FIELDS, { atLeastOne: true });
  const report = reportFor(user, params.report_id);
  requirePending(report, 'edited');
  Object.assign(report, fields, { updated_at: nowIso() });
  db.persist();
  return ok(toReport(report, user));
}

function cancelReport({ params, user }) {
  const report = loadReport(params.report_id);
  if (report.user_id !== user.id) throw resourceForbidden('report', params.report_id);
  requirePending(report, 'cancelled');
  Object.assign(report, { report_status: REPORT_STATUS.CANCELLED, updated_at: nowIso() });
  db.persist();
  return ok(toReport(report, user));
}

function addReportPhoto({ params, formData, user }) {
  const report = reportFor(user, params.report_id); 
  const file = validateUpload(formData?.get?.('file'));
  requirePending(report, 'given new photos');
  const row = addPhoto(db.tables.item_photos, file, { reportId: report.id, makePrimary: readFormBool(formData, 'is_primary') });
  db.persist();
  return created(toPhoto(row));
}

function reviewReport({ params, json, user }) {
  const body = validateBody(json, {
    decision: { type: 'enum', values: Object.values(REVIEW_DECISION), required: true },
    review_note: { type: 'text', min: 1, max: 2000, nullable: true },
    category: { type: 'category', nullable: true },
  });
  const report = loadReport(params.report_id);
  requirePending(report, 'reviewed');
  const approved = body.decision === REVIEW_DECISION.APPROVED;
  const now = nowIso();

  if (approved && report.report_type === REPORT_TYPE.FOUND) {
    const item = createItemRow(
      {
        title: report.title,
        description: report.description,
        category: body.category || report.category || DEFAULT_CATEGORY,
        location_found_or_lost: report.location,
        found_date: report.reported_date,
      },
      report.user_id,
    );
    for (const photo of db.tables.item_photos) {
      if (photo.report_id === report.id) Object.assign(photo, { item_id: item.id, report_id: null });
    }
    report.item_id = item.id;
  }
  Object.assign(report, {
    report_status: approved ? REPORT_STATUS.APPROVED : REPORT_STATUS.REJECTED,
    reviewed_by_user_id: user.id,
    reviewed_at: now,
    review_note: body.review_note ?? null,
    updated_at: now,
  });
  db.persist();
  return ok(toReport(report, user));
}

export const reportRoutes = [
  { method: 'POST', path: '/reports', roles: anyRole, handler: submitReport },
  { method: 'GET', path: '/reports', roles: adminOnly, handler: reportQueue },
  {
    method: 'GET',
    path: '/reports/:report_id',
    roles: anyRole,
    handler: ({ params, user }) => ok(toReport(reportFor(user, params.report_id), user)),
  },
  { method: 'PATCH', path: '/reports/:report_id', roles: anyRole, handler: updateReport },
  { method: 'PATCH', path: '/reports/:report_id/cancel', roles: anyRole, handler: cancelReport },
  { method: 'POST', path: '/reports/:report_id/photos', roles: anyRole, handler: addReportPhoto },
  { method: 'PATCH', path: '/reports/:report_id/review', roles: adminOnly, handler: reviewReport },
];
