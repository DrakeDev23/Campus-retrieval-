import { CLAIM_STATUS, REPORT_STATUS } from '../../../constants/enums.js';
import { db } from '../db.js';
import { ok } from '../http.js';
import { anyRole, nowIso, paginate, parsePaging, queryEnum, validateBody } from '../util.js';
import { toClaim } from './claims.js';
import { toReport } from './reports.js';

export const toUserProfile = (u) => ({
  id: u.id,
  clerk_user_id: u.clerk_user_id,
  email: u.email,
  first_name: u.first_name ?? null,
  last_name: u.last_name ?? null,
  role: u.role,
  is_active: u.is_active,
  created_at: u.created_at,
  updated_at: u.updated_at,
});

function updateMe({ json, user }) {
  const fields = validateBody(
    json,
    {
      first_name: { type: 'text', min: 1, max: 255, nullable: true },
      last_name: { type: 'text', min: 1, max: 255, nullable: true },
    },
    { atLeastOne: true },
  );
  Object.assign(user, fields, { updated_at: nowIso() });
  db.persist();
  return ok(toUserProfile(user));
}

function myReports({ query, user }) {
  const paging = parsePaging(query);
  const status = queryEnum(query, 'status', Object.values(REPORT_STATUS));
  const rows = db.tables.item_reports
    .filter((r) => r.user_id === user.id && !r.deleted_at && (!status || r.report_status === status))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return ok(paginate(rows, paging, (r) => toReport(r, user)));
}

function myClaims({ query, user }) {
  const paging = parsePaging(query);
  const status = queryEnum(query, 'status', Object.values(CLAIM_STATUS));
  const rows = db.tables.claims
    .filter((c) => c.claimant_user_id === user.id && !c.deleted_at && (!status || c.claim_status === status))
    .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));
  return ok(paginate(rows, paging, (c) => toClaim(c, user)));
}

export const userRoutes = [
  { method: 'GET', path: '/users/me', roles: anyRole, handler: ({ user }) => ok(toUserProfile(user)) },
  { method: 'PATCH', path: '/users/me', roles: anyRole, handler: updateMe },
  { method: 'GET', path: '/users/me/reports', roles: anyRole, handler: myReports },
  { method: 'GET', path: '/users/me/claims', roles: anyRole, handler: myClaims },
];
