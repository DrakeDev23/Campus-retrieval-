import { CLAIM_STATUS, ITEM_STATUS, REVIEW_DECISION } from '../../../constants/enums.js';
import { db } from '../db.js';
import { conflict, created, ok } from '../http.js';
import {
  adminOnly,
  anyRole,
  isAdmin,
  newId,
  nowIso,
  pickupReference,
  resourceForbidden,
  resourceNotFound,
  studentOnly,
  toUserSummary,
  validateBody,
} from '../util.js';

export const COMPETING_CLAIM_NOTE = 'Competing claim approved';
const ACTIVE_CLAIM_STATUSES = [CLAIM_STATUS.PENDING_REVIEW, CLAIM_STATUS.APPROVED];
const PICKUP_STATUSES = [CLAIM_STATUS.APPROVED, CLAIM_STATUS.CLOSED];

const findUser = (id) => db.tables.users.find((u) => u.id === id) || null;

function toClaimItem(itemId) {
  const item = db.tables.items.find((i) => i.id === itemId);
  return item
    ? {
        id: item.id,
        title: item.title,
        category: item.category,
        item_status: item.item_status,
        location_found_or_lost: item.location_found_or_lost,
      }
    : null;
}

export function toClaim(claim, viewer) {
  const base = {
    id: claim.id,
    item_id: claim.item_id,
    claimant_user_id: claim.claimant_user_id,
    claim_status: claim.claim_status,
    claim_message: claim.claim_message,
    submitted_at: claim.submitted_at,
    reviewed_at: claim.reviewed_at,
    resolved_at: claim.resolved_at,
    item: toClaimItem(claim.item_id),
  };
  if (!isAdmin(viewer)) return base;
  return {
    ...base,
    reviewed_by_user_id: claim.reviewed_by_user_id,
    review_note: claim.review_note,
    claimant: toUserSummary(findUser(claim.claimant_user_id)),
    pickup_reference: PICKUP_STATUSES.includes(claim.claim_status) ? pickupReference(claim.id) : null,
  };
}

export function recordClaimStatus(claim, newStatus, actor, note = null) {
  db.tables.claim_status_history.push({
    id: newId(),
    claim_id: claim.id,
    previous_status: claim.claim_status !== newStatus ? claim.claim_status : null,
    new_status: newStatus,
    changed_by_user_id: actor.id,
    changed_at: nowIso(),
    note,
  });
  claim.claim_status = newStatus;
}

function loadClaim(claimId) {
  const claim = db.tables.claims.find((c) => c.id === claimId && !c.deleted_at);
  if (!claim) throw resourceNotFound('claim', claimId);
  return claim;
}

export function claimFor(user, claimId) {
  const claim = loadClaim(claimId);
  if (!isAdmin(user) && claim.claimant_user_id !== user.id) throw resourceForbidden('claim', claimId);
  return claim;
}

function submitClaim({ json, user }) {
  const body = validateBody(json, {
    item_id: { type: 'id', required: true },
    claim_message: { type: 'text', min: 10, max: 2000, required: true },
  });
  const item = db.tables.items.find((i) => i.id === body.item_id && !i.deleted_at);
  if (!item || item.item_status !== ITEM_STATUS.ACTIVE) throw resourceNotFound('item', body.item_id);
  const existing = db.tables.claims.some(
    (c) => c.item_id === item.id && c.claimant_user_id === user.id && ACTIVE_CLAIM_STATUSES.includes(c.claim_status) && !c.deleted_at,
  );
  if (existing) throw conflict('You already have an active claim on this item.');

  const claim = {
    id: newId(),
    item_id: item.id,
    claimant_user_id: user.id,
    claim_status: null,
    claim_message: body.claim_message,
    submitted_at: nowIso(),
    reviewed_by_user_id: null,
    reviewed_at: null,
    review_note: null,
    resolved_at: null,
    deleted_at: null,
  };
  recordClaimStatus(claim, CLAIM_STATUS.PENDING_REVIEW, user);
  db.tables.claims.push(claim);
  db.persist();
  return created(toClaim(claim, user));
}

function withdrawClaim({ params, user }) {
  const claim = loadClaim(params.claim_id);
  if (claim.claimant_user_id !== user.id) throw resourceForbidden('claim', params.claim_id);
  if (claim.claim_status !== CLAIM_STATUS.PENDING_REVIEW) {
    throw conflict(`Only pending claims can be withdrawn (this one is ${claim.claim_status}).`);
  }
  recordClaimStatus(claim, CLAIM_STATUS.WITHDRAWN, user);
  claim.resolved_at = nowIso();
  db.persist();
  return ok(toClaim(claim, user));
}

function reviewClaim({ params, json, user }) {
  const body = validateBody(json, {
    decision: { type: 'enum', values: Object.values(REVIEW_DECISION), required: true },
    review_note: { type: 'text', min: 1, max: 2000, nullable: true },
  });
  const claim = loadClaim(params.claim_id);
  const item = db.tables.items.find((i) => i.id === claim.item_id);
  if (!item) throw resourceNotFound('item', claim.item_id);
  if (claim.claim_status !== CLAIM_STATUS.PENDING_REVIEW) {
    throw conflict(`This claim was already reviewed (${claim.claim_status}).`);
  }
  const approving = body.decision === REVIEW_DECISION.APPROVED;
  if (approving && item.item_status !== ITEM_STATUS.ACTIVE) {
    throw conflict(`This item is no longer available (${item.item_status}); another claim may have been approved.`);
  }

  const now = nowIso();
  const note = body.review_note ?? null;
  Object.assign(claim, { reviewed_by_user_id: user.id, reviewed_at: now, review_note: note, resolved_at: now });
  recordClaimStatus(claim, approving ? CLAIM_STATUS.APPROVED : CLAIM_STATUS.REJECTED, user, note);

  const competing = [];
  if (approving) {
    Object.assign(item, { item_status: ITEM_STATUS.CLAIMED, updated_at: now });
    for (const other of db.tables.claims) {
      if (other.item_id !== item.id || other.id === claim.id || other.claim_status !== CLAIM_STATUS.PENDING_REVIEW) continue;
      recordClaimStatus(other, CLAIM_STATUS.REJECTED, user, COMPETING_CLAIM_NOTE);
      Object.assign(other, { reviewed_by_user_id: user.id, reviewed_at: now, review_note: COMPETING_CLAIM_NOTE, resolved_at: now });
      competing.push(other.id);
    }
  }
  db.persist();
  return ok({ claim: toClaim(claim, user), item_status: item.item_status, auto_rejected_claim_ids: competing });
}

function claimHistory({ params, user }) {
  const claim = claimFor(user, params.claim_id);
  const rows = db.tables.claim_status_history
    .filter((h) => h.claim_id === claim.id)
    .sort((a, b) => a.changed_at.localeCompare(b.changed_at));
  return ok(
    rows.map((h) => {
      const row = { id: h.id, claim_id: h.claim_id, previous_status: h.previous_status, new_status: h.new_status, changed_at: h.changed_at };
      return isAdmin(user) ? { ...row, changed_by_user_id: h.changed_by_user_id, note: h.note } : row;
    }),
  );
}

export const claimRoutes = [
  { method: 'POST', path: '/claims', roles: studentOnly, handler: submitClaim },
  {
    method: 'GET',
    path: '/claims/:claim_id',
    roles: anyRole,
    handler: ({ params, user }) => ok(toClaim(claimFor(user, params.claim_id), user)),
  },
  { method: 'PATCH', path: '/claims/:claim_id/withdraw', roles: studentOnly, handler: withdrawClaim },
  { method: 'PATCH', path: '/claims/:claim_id/review', roles: adminOnly, handler: reviewClaim },
  { method: 'GET', path: '/claims/:claim_id/status-history', roles: anyRole, handler: claimHistory },
];
