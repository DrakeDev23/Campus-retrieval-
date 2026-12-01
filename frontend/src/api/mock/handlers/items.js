import { CLAIM_STATUS, ITEM_STATUS } from '../../../constants/enums.js';
import { db } from '../db.js';
import { created, forbidden, noContent, ok, unprocessable } from '../http.js';
import { presign } from '../s3.js';
import {
  addPhoto,
  adminOnly,
  anyRole,
  isAdmin,
  newId,
  nowIso,
  paginate,
  parsePaging,
  queryBool,
  queryEnum,
  readFormBool,
  resourceNotFound,
  sortPhotos,
  toPhoto,
  validateBody,
  validateUpload,
} from '../util.js';
import { recordClaimStatus, toClaim } from './claims.js';

const SORTS = {
  '-updated_at': (a, b) => b.updated_at.localeCompare(a.updated_at),
  updated_at: (a, b) => a.updated_at.localeCompare(b.updated_at),
  '-created_at': (a, b) => b.created_at.localeCompare(a.created_at),
  created_at: (a, b) => a.created_at.localeCompare(b.created_at),
  title: (a, b) => a.title.toLowerCase().localeCompare(b.title.toLowerCase()),
};

const MANUAL_TRANSITIONS = {
  [ITEM_STATUS.ACTIVE]: [ITEM_STATUS.ARCHIVED],
  [ITEM_STATUS.CLAIMED]: [ITEM_STATUS.RESOLVED],
};

const ITEM_FIELDS = {
  title: { type: 'text', min: 1, max: 255 },
  category: { type: 'category' },
  description: { type: 'text', min: 1, max: 5000, nullable: true },
  location_found_or_lost: { type: 'text', min: 1, max: 500 },
  found_date: { type: 'date', nullable: true },
};

export const pendingClaimCount = (itemId) =>
  db.tables.claims.filter((c) => c.item_id === itemId && c.claim_status === CLAIM_STATUS.PENDING_REVIEW && !c.deleted_at).length;

function primaryPhoto(itemId) {
  const photo = db.tables.item_photos.find((p) => p.item_id === itemId && p.is_primary);
  return photo ? { id: photo.id, presigned_url: presign(photo) } : null;
}

function toItemSummary(item, viewer) {
  const summary = {
    id: item.id,
    title: item.title,
    category: item.category,
    item_status: item.item_status,
    location_found_or_lost: item.location_found_or_lost,
    description: item.description,
    found_date: item.found_date,
    created_at: item.created_at,
    updated_at: item.updated_at,
    primary_photo: primaryPhoto(item.id),
  };
  return isAdmin(viewer) ? { ...summary, pending_claim_count: pendingClaimCount(item.id) } : summary;
}

export function toItemDetail(item, viewer) {
  const detail = { ...toItemSummary(item, { role: null }), lost_date: item.lost_date, resolved_at: item.resolved_at };
  if (!isAdmin(viewer)) return detail;
  return {
    ...detail,
    reported_by_user_id: item.reported_by_user_id,
    resolved_by_user_id: item.resolved_by_user_id,
    pending_claim_count: pendingClaimCount(item.id),
  };
}

export function findVisibleItem(user, itemId) {
  const item = db.tables.items.find((i) => i.id === itemId && !i.deleted_at);
  if (!item || (!isAdmin(user) && item.item_status !== ITEM_STATUS.ACTIVE)) throw resourceNotFound('item', itemId);
  return item;
}

export function createItemRow(fields, reportedBy) {
  const now = nowIso();
  const item = {
    id: newId(),
    reported_by_user_id: reportedBy,
    category: fields.category,
    title: fields.title,
    description: fields.description ?? null,
    item_status: ITEM_STATUS.ACTIVE,
    location_found_or_lost: fields.location_found_or_lost,
    found_date: fields.found_date ?? null,
    lost_date: null,
    created_at: now,
    updated_at: now,
    resolved_at: null,
    resolved_by_user_id: null,
    deleted_at: null,
  };
  db.tables.items.push(item);
  return item;
}

function listItems({ query, user }) {
  const paging = parsePaging(query);
  const status = queryEnum(query, 'status', Object.values(ITEM_STATUS));
  const hasPending = queryBool(query, 'has_pending_claims');
  const sort = queryEnum(query, 'sort', Object.keys(SORTS)) || '-updated_at';
  const keyword = String(query.keyword ?? '').trim().toLowerCase();
  const category = String(query.category ?? '').trim().toLowerCase();
  const location = String(query.location ?? '').trim().toLowerCase();

  if (!isAdmin(user) && ((status && status !== ITEM_STATUS.ACTIVE) || hasPending !== null)) {
    throw forbidden('Only administrators can filter by item status or claims.');
  }

  let rows = db.tables.items.filter((i) => !i.deleted_at);
  if (isAdmin(user)) {
    if (status) rows = rows.filter((i) => i.item_status === status);
    if (hasPending !== null) rows = rows.filter((i) => (pendingClaimCount(i.id) > 0) === hasPending);
  } else {
    rows = rows.filter((i) => i.item_status === ITEM_STATUS.ACTIVE);
  }
  if (keyword) {
    rows = rows.filter((i) => `${i.title} ${i.description ?? ''} ${i.category}`.toLowerCase().includes(keyword));
  }
  if (category) rows = rows.filter((i) => i.category === category);
  if (location) rows = rows.filter((i) => (i.location_found_or_lost ?? '').toLowerCase().includes(location));

  rows.sort((a, b) => SORTS[sort](a, b) || a.id.localeCompare(b.id));
  return ok(paginate(rows, paging, (i) => toItemSummary(i, user)));
}

function createItem({ json, user }) {
  const fields = validateBody(json, {
    ...ITEM_FIELDS,
    title: { ...ITEM_FIELDS.title, required: true },
    category: { ...ITEM_FIELDS.category, required: true },
    location_found_or_lost: { ...ITEM_FIELDS.location_found_or_lost, required: true },
  });
  const item = createItemRow(fields, user.id);
  db.persist();
  return created(toItemDetail(item, user));
}

function updateItem({ params, json, user }) {
  const fields = validateBody(json, { ...ITEM_FIELDS, lost_date: { type: 'date', nullable: true } }, { atLeastOne: true });
  const item = findVisibleItem(user, params.item_id);
  Object.assign(item, fields, { updated_at: nowIso() });
  db.persist();
  return ok(toItemDetail(item, user));
}

function updateItemStatus({ params, json, user }) {
  const body = validateBody(json, {
    item_status: { type: 'enum', values: Object.values(ITEM_STATUS), required: true },
    note: { type: 'text', min: 1, max: 2000, nullable: true },
  });
  const item = findVisibleItem(user, params.item_id);
  const target = body.item_status;
  if (!(MANUAL_TRANSITIONS[item.item_status] || []).includes(target)) {
    const hint = target === ITEM_STATUS.CLAIMED ? ' Items become claimed by approving a claim.' : '';
    throw unprocessable(`An item cannot move from ${item.item_status} to ${target}.${hint}`);
  }

  const now = nowIso();
  const resolving = target === ITEM_STATUS.RESOLVED;
  const affected = resolving ? CLAIM_STATUS.APPROVED : CLAIM_STATUS.PENDING_REVIEW;
  const next = resolving ? CLAIM_STATUS.CLOSED : CLAIM_STATUS.REJECTED;
  const note = body.note || (resolving ? 'Item handed over' : 'Item archived');

  for (const claim of db.tables.claims.filter((c) => c.item_id === item.id && c.claim_status === affected && !c.deleted_at)) {
    recordClaimStatus(claim, next, user, note);
    claim.resolved_at = now;
    if (next === CLAIM_STATUS.REJECTED) Object.assign(claim, { reviewed_at: now, reviewed_by_user_id: user.id, review_note: note });
  }
  Object.assign(item, { item_status: target, resolved_at: now, resolved_by_user_id: user.id, updated_at: now });
  db.persist();
  return ok(toItemDetail(item, user));
}

function listItemClaims({ params, user }) {
  const item = db.tables.items.find((i) => i.id === params.item_id && !i.deleted_at);
  if (!item) throw resourceNotFound('item', params.item_id);
  const rows = db.tables.claims
    .filter((c) => c.item_id === item.id && !c.deleted_at)
    .sort((a, b) => a.submitted_at.localeCompare(b.submitted_at) || a.id.localeCompare(b.id));
  return ok(rows.map((c) => toClaim(c, user)));
}

const photosFor = (itemId) => sortPhotos(db.tables.item_photos.filter((p) => p.item_id === itemId));

function findPhoto(user, itemId, photoId) {
  const item = findVisibleItem(user, itemId);
  const photo = db.tables.item_photos.find((p) => p.id === photoId && p.item_id === item.id);
  if (!photo) throw resourceNotFound('item_photo', photoId);
  return photo;
}

function uploadItemPhoto({ params, formData, user }) {
  const item = findVisibleItem(user, params.item_id);
  const file = validateUpload(formData?.get?.('file'));
  const row = addPhoto(db.tables.item_photos, file, { itemId: item.id, makePrimary: readFormBool(formData, 'is_primary') });
  db.persist();
  return created(toPhoto(row));
}

function deleteItemPhoto({ params, user }) {
  const photo = findPhoto(user, params.item_id, params.photo_id);
  const photos = db.tables.item_photos;
  photos.splice(photos.indexOf(photo), 1);
  if (photo.is_primary) {
    const [successor] = [...photos.filter((p) => p.item_id === photo.item_id)].sort(
      (a, b) => a.uploaded_at.localeCompare(b.uploaded_at) || a.id.localeCompare(b.id),
    );
    if (successor) successor.is_primary = true;
  }
  db.persist();
  return noContent();
}

function setPrimaryPhoto({ params, user }) {
  const photo = findPhoto(user, params.item_id, params.photo_id);
  if (!photo.is_primary) {
    db.tables.item_photos.forEach((p) => p.item_id === photo.item_id && (p.is_primary = false));
    photo.is_primary = true;
    db.persist();
  }
  return ok(toPhoto(photo));
}

export const itemRoutes = [
  { method: 'GET', path: '/items', roles: anyRole, handler: listItems },
  { method: 'GET', path: '/items/search', roles: anyRole, handler: listItems },
  { method: 'POST', path: '/items', roles: adminOnly, handler: createItem },
  {
    method: 'GET',
    path: '/items/:item_id',
    roles: anyRole,
    handler: ({ params, user }) => ok(toItemDetail(findVisibleItem(user, params.item_id), user)),
  },
  { method: 'PATCH', path: '/items/:item_id', roles: adminOnly, handler: updateItem },
  { method: 'PATCH', path: '/items/:item_id/status', roles: adminOnly, handler: updateItemStatus },
  { method: 'GET', path: '/items/:item_id/claims', roles: adminOnly, handler: listItemClaims },
  {
    method: 'GET',
    path: '/items/:item_id/photos',
    roles: anyRole,
    handler: ({ params, user }) => ok(photosFor(findVisibleItem(user, params.item_id).id).map(toPhoto)),
  },
  { method: 'POST', path: '/items/:item_id/photos', roles: adminOnly, handler: uploadItemPhoto },
  {
    method: 'GET',
    path: '/items/:item_id/photos/:photo_id',
    roles: anyRole,
    handler: ({ params, user }) => ok(toPhoto(findPhoto(user, params.item_id, params.photo_id))),
  },
  { method: 'DELETE', path: '/items/:item_id/photos/:photo_id', roles: adminOnly, handler: deleteItemPhoto },
  { method: 'PATCH', path: '/items/:item_id/photos/:photo_id/primary', roles: adminOnly, handler: setPrimaryPhoto },
];
