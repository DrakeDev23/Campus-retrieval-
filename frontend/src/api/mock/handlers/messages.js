import { db } from '../db.js';
import { created, ok } from '../http.js';
import { anyRole, newId, nowIso, validateBody } from '../util.js';
import { claimFor } from './claims.js';

function toMessage(message) {
  const sender = db.tables.users.find((u) => u.id === message.sender_user_id);
  return {
    id: message.id,
    claim_id: message.claim_id,
    sender_user_id: message.sender_user_id,
    sender_role: sender?.role ?? 'unknown',
    content: message.content,
    created_at: message.created_at,
  };
}

function listMessages({ params, user }) {
  const claim = claimFor(user, params.claim_id);
  const rows = db.tables.claim_messages
    .filter((m) => m.claim_id === claim.id)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  return ok(rows.map(toMessage));
}

function postMessage({ params, json, user }) {
  const body = validateBody(json, { content: { type: 'text', min: 1, max: 2000, required: true } });
  const claim = claimFor(user, params.claim_id);
  const message = { id: newId(), claim_id: claim.id, sender_user_id: user.id, content: body.content, created_at: nowIso() };
  db.tables.claim_messages.push(message);
  db.persist();
  return created(toMessage(message));
}

export const messageRoutes = [
  { method: 'GET', path: '/claims/:claim_id/messages', roles: anyRole, handler: listMessages },
  { method: 'POST', path: '/claims/:claim_id/messages', roles: anyRole, handler: postMessage },
];
