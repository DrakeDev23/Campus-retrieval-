"""Informational pickup reference for approved claims (implementation-plan.md Phase 12,
security-design.md §12). There is no redemption endpoint: staff confirm handover in the admin
portal (PATCH /items/{id}/status -> resolved) after checking the student's ID.

The QR payload carries no user data and no database key:
    CLF1.<pickup_reference>.<expires_unix>.<signature>
pickup_reference is an HMAC of the claim ID (stable, not reversible); the signature is an
HMAC-SHA256 over reference and expiry, so a card cannot be forged or extended.
"""

import base64
import hashlib
import hmac
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status

from app.core.config import settings
from app.models.claim import Claim
from app.models.enums import ClaimStatus
from app.models.item import Item
from app.schemas.qr import QrReferenceResponse
from app.services import privacy
from app.models.user import User

PREFIX = "CLF1"
NOTICE = (
    "Possession of this QR code does not establish ownership. "
    "Present student ID at campus lost-and-found desk."
)


def _hmac(message: str) -> bytes:
    return hmac.new(settings.QR_SIGNING_SECRET.encode(), message.encode(), hashlib.sha256).digest()


def pickup_reference(claim_id: uuid.UUID) -> str:
    code = base64.b32encode(_hmac(f"pickup:{claim_id}")).decode()[:10]
    return f"{code[:5]}-{code[5:]}"


def signed_reference(claim_id: uuid.UUID, now: datetime | None = None) -> tuple[str, str, datetime]:
    now = now or datetime.now(timezone.utc)
    expires_at = (now + timedelta(hours=settings.QR_REFERENCE_TTL_HOURS)).replace(microsecond=0)
    ref = pickup_reference(claim_id)
    exp = int(expires_at.timestamp())
    sig = base64.urlsafe_b64encode(_hmac(f"{PREFIX}.{ref}.{exp}")).decode().rstrip("=")
    return f"{PREFIX}.{ref}.{exp}.{sig}", ref, expires_at


def pickup_card(claim: Claim, item: Item, viewer: User) -> QrReferenceResponse:
    """The caller has already checked that the viewer is the claimant or an administrator."""
    if claim.claim_status != ClaimStatus.APPROVED:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "A pickup reference is only available for approved claims.")
    now = datetime.now(timezone.utc)
    token, ref, expires_at = signed_reference(claim.id, now)
    return QrReferenceResponse(
        claim_id=claim.id,
        item_id=claim.item_id,
        item_title=privacy.display_title(item, viewer),
        qr_reference=token,
        pickup_reference=ref,
        notice=NOTICE,
        created_at=now,
        expires_at=expires_at,
    )
