

import { PAGINATION, ROLE } from '../../constants/enums.js';
import { forbidden, notFound, payloadTooLarge, unprocessable, unsupportedMediaType } from './http.js';
import { presign } from './s3.js';

export const anyRole = [ROLE.STUDENT, ROLE.ADMINISTRATOR];
export const adminOnly = [ROLE.ADMINISTRATOR];
export const studentOnly = [ROLE.STUDENT];

export const isAdmin = (user) => user?.role === ROLE.ADMINISTRATOR;
export const nowIso = () => new Date().toISOString();

export function newId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const hex = () => Math.floor(Math.random() * 16).toString(16);
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, hex);
}

export const resourceNotFound = (resource, id) =>
  notFound(`${resource.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())} not found.`, {
    resource,
    resource_id: String(id),
  });
export const resourceForbidden = (resource, id) =>
  forbidden(`You do not have permission to access this ${resource.replace(/_/g, ' ')}.`, {
    resource,
    resource_id: String(id),
  });

const CONTROL_CHARS = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function localToday() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fail(fields) {
  const first = fields[0];
  return unprocessable(first.field ? `${first.field}: ${first.message}` : first.message, { fields });
}

function checkField(name, rule, raw, errors) {
  if (raw === null) {
    if (rule.nullable) return null;
    errors.push({ field: name, message: 'cannot be null' });
    return undefined;
  }
  switch (rule.type) {
    case 'text':
    case 'category': {
      if (typeof raw !== 'string') {
        errors.push({ field: name, message: 'Input should be a valid string' });
        return undefined;
      }
      let value = raw.replace(CONTROL_CHARS, '').trim();
      if (rule.type === 'category') value = value.toLowerCase();
      const min = rule.min ?? 1;
      const max = rule.max ?? (rule.type === 'category' ? 100 : 2000);
      if (value.length < min) errors.push({ field: name, message: `must be at least ${min} characters` });
      else if (value.length > max) errors.push({ field: name, message: `must be at most ${max} characters` });
      return value;
    }
    case 'date': {
      if (typeof raw !== 'string' || !DATE_RE.test(raw) || Number.isNaN(new Date(`${raw}T00:00:00Z`).getTime())) {
        errors.push({ field: name, message: 'Input should be a valid date' });
        return undefined;
      }
      if (rule.notFuture && raw > localToday()) {
        errors.push({ field: name, message: `${name} cannot be in the future` });
      }
      return raw;
    }
    case 'enum':
      if (!rule.values.includes(raw)) {
        errors.push({ field: name, message: `Input should be ${rule.values.map((v) => `'${v}'`).join(' or ')}` });
      }
      return raw;
    case 'id':
      if (typeof raw !== 'string' || !raw.trim()) errors.push({ field: name, message: 'Input should be a valid UUID' });
      return raw;
    default:
      return raw;
  }
}

export function validateBody(body, schema, { atLeastOne = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw fail([{ field: '', message: 'Input should be a valid dictionary or object' }]);
  }
  const errors = [];
  const out = {};
  for (const key of Object.keys(body)) {
    if (!(key in schema)) errors.push({ field: key, message: 'Extra inputs are not permitted' });
  }
  for (const [name, rule] of Object.entries(schema)) {
    if (!(name in body) || body[name] === undefined) {
      if (rule.required) errors.push({ field: name, message: 'Field required' });
      continue;
    }
    const value = checkField(name, rule, body[name], errors);
    if (value !== undefined) out[name] = value;
  }
  if (!errors.length && atLeastOne && Object.keys(body).length === 0) {
    errors.push({ field: '', message: 'Value error, at least one field is required' });
  }
  if (errors.length) throw fail(errors);
  return out;
}

export function queryEnum(query, name, values) {
  const raw = query[name];
  if (raw === undefined || raw === null || raw === '') return null;
  if (!values.includes(raw)) throw fail([{ field: name, message: `Input should be ${values.map((v) => `'${v}'`).join(' or ')}` }]);
  return raw;
}

export function queryBool(query, name) {
  const raw = query[name];
  if (raw === undefined || raw === null || raw === '') return null;
  const value = String(raw).toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(value)) return true;
  if (['false', '0', 'no', 'off'].includes(value)) return false;
  throw fail([{ field: name, message: 'Input should be a valid boolean' }]);
}

function queryInt(query, name, fallback, max) {
  const raw = query[name];
  if (raw === undefined || raw === null || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value)) throw fail([{ field: name, message: 'Input should be a valid integer' }]);
  if (value < 1) throw fail([{ field: name, message: 'Input should be greater than or equal to 1' }]);
  if (max && value > max) throw fail([{ field: name, message: `Input should be less than or equal to ${max}` }]);
  return value;
}

export function parsePaging(query) {
  return {
    page: queryInt(query, 'page', PAGINATION.DEFAULT_PAGE),
    pageSize: queryInt(query, 'page_size', PAGINATION.DEFAULT_PAGE_SIZE, PAGINATION.MAX_PAGE_SIZE),
  };
}

export function paginate(rows, { page, pageSize }, map) {
  const start = (page - 1) * pageSize;
  return { items: rows.slice(start, start + pageSize).map(map), page, page_size: pageSize, total: rows.length };
}

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const COLORS = ['#2563eb', '#0d9488', '#7c3aed', '#db2777', '#ea580c', '#475569'];

export const isUpload = (value) => Boolean(value) && typeof value === 'object' && typeof value.size === 'number';

export function validateUpload(file, field = 'file') {
  if (!isUpload(file)) throw fail([{ field, message: 'Field required' }]);
  if (file.size > MAX_UPLOAD_BYTES) throw payloadTooLarge();
  if (file.size === 0) throw unprocessable('The uploaded file is empty.');
  if (!EXTENSIONS[file.type]) throw unsupportedMediaType('Upload a JPEG, PNG, or WebP image.');
  return file;
}

export function readFormBool(formData, name) {
  const raw = formData?.get?.(name);
  if (raw === null || raw === undefined || raw === '') return null;
  return ['true', '1', 'yes', 'on'].includes(String(raw).toLowerCase());
}

export function buildPhotoRow(file, { itemId = null, reportId = null, isPrimary }) {
  const id = newId();
  const prefix = reportId ? 'reports' : 'items';
  const name = file.name || 'upload';
  return {
    id,
    item_id: itemId,
    report_id: reportId,
    s3_object_key: `${prefix}/${reportId || itemId}/${id}.${EXTENSIONS[file.type]}`,
    original_filename: name,
    mime_type: file.type,
    file_size_bytes: file.size,
    uploaded_at: nowIso(),
    is_primary: isPrimary,
    mock_color: COLORS[Math.floor(Math.random() * COLORS.length)],
    mock_label: name,
  };
}

export function addPhoto(photos, file, { itemId = null, reportId = null, makePrimary = null }) {
  const sameParent = (p) => (reportId ? p.report_id === reportId : p.item_id === itemId);
  const hasPrimary = photos.some((p) => sameParent(p) && p.is_primary);
  const primary = makePrimary === null ? !hasPrimary : makePrimary;
  if (primary && hasPrimary) photos.forEach((p) => sameParent(p) && (p.is_primary = false));
  const row = buildPhotoRow(file, { itemId, reportId, isPrimary: primary });
  photos.push(row);
  return row;
}

export function sortPhotos(photos) {
  return [...photos].sort(
    (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.uploaded_at.localeCompare(b.uploaded_at) || a.id.localeCompare(b.id),
  );
}

export const toPhoto = (photo) => ({
  id: photo.id,
  item_id: photo.item_id,
  report_id: photo.report_id,
  s3_object_key: photo.s3_object_key,
  presigned_url: presign(photo),
  original_filename: photo.original_filename,
  mime_type: photo.mime_type,
  file_size_bytes: photo.file_size_bytes,
  is_primary: photo.is_primary,
  uploaded_at: photo.uploaded_at,
});

export const toUserSummary = (user) =>
  user
    ? {
        id: user.id,
        email: user.email,
        first_name: user.first_name ?? null,
        last_name: user.last_name ?? null,
        student_id: user.student_id ?? null,
      }
    : null;

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function hashCode(text, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 2654435761) >>> 0;
  return h;
}
function base32(text, length, seed = 7) {
  let out = '';
  let h = hashCode(text, seed);
  while (out.length < length) {
    out += B32[h % 32];
    h = Math.floor(h / 32);
    if (h < 32) h = hashCode(`${text}:${out}`, seed + out.length);
  }
  return out;
}

export function pickupReference(claimId) {
  const code = base32(`pickup:${claimId}`, 10);
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

export function signedQrReference(claimId, expiresUnix) {
  const ref = pickupReference(claimId);
  const sig = base32(`CLF1.${ref}.${expiresUnix}`, 43, 11);
  return `CLF1.${ref}.${expiresUnix}.${sig}`;
}
