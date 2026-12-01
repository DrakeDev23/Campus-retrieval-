import { CLAIM_STATUS } from '../../../constants/enums.js';
import { db } from '../db.js';
import { forbidden, ok } from '../http.js';
import { anyRole, pickupReference, signedQrReference } from '../util.js';
import { claimFor } from './claims.js';

const NOTICE =
  'Possession of this QR code does not establish ownership. Present student ID at campus lost-and-found desk.';
const TTL_HOURS = 72;

function claimQr({ params, user }) {
  const claim = claimFor(user, params.claim_id);
  if (claim.claim_status !== CLAIM_STATUS.APPROVED) {
    throw forbidden('A pickup reference is only available for approved claims.');
  }
  const item = db.tables.items.find((i) => i.id === claim.item_id);
  const now = new Date();
  now.setMilliseconds(0);
  const expires = new Date(now.getTime() + TTL_HOURS * 3600 * 1000);
  return ok({
    claim_id: claim.id,
    item_id: claim.item_id,
    item_title: item?.title ?? '',
    qr_reference: signedQrReference(claim.id, Math.floor(expires.getTime() / 1000)),
    pickup_reference: pickupReference(claim.id),
    status: 'informational_only',
    notice: NOTICE,
    created_at: now.toISOString(),
    expires_at: expires.toISOString(),
  });
}

export const qrRoutes = [{ method: 'GET', path: '/claims/:claim_id/qr', roles: anyRole, handler: claimQr }];
