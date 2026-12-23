"""QR handover: staff send a signed code through the claim's message thread, the student shows it at the desk,
staff scan it, review the claim, check the student's physical ID and only then confirm.

Token
    CLF2.<handle>.<expires_unix>.<signature>
`handle` is 128 random bits stored in `handover_tokens`; the signature is an HMAC-SHA256 (QR_SIGNING_SECRET, its own
domain prefix) over handle and expiry. The code holds no name, email, student ID, claim ID or item ID. A forged or
altered code fails the signature check before any database lookup. The code is rebuilt from the stored row each
time the claimant opens it, so nothing secret is stored beyond the handle, and it is never written to a message,
notification, preview, email or log line.

Rules
- Only an administrator can send a code, only for an approved claim whose item is `claimed`, and not on their own
  claim or on an item where they hold a claim (authz.forbid_staff_conflict, as for staff messages and the PIN).
- Sending a new code revokes the open one. A code is valid for HANDOVER_TOKEN_TTL_HOURS from the moment it is sent.
- Scanning only looks things up. The item is released by `confirm`, which needs `id_verified` and runs in one
  transaction under the same lock order as everything else (item row, claim row, token row). The redemption is a
  conditional UPDATE (`redeemed_at IS NULL AND revoked_at IS NULL AND expires_at > now`) backed by a unique index,
  so a code works once. QR and manual handover end in the same state (claim closed, item resolved), so whichever
  commits first makes the other fail its status check.
- Every send, revoke, scan, refusal (including expired, revoked, redeemed, forged) and confirmation writes an audit
  line with IDs and outcomes only.
"""

import base64
import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import NoReturn, cast

from fastapi import HTTPException
from sqlalchemy import CursorResult, select, update
from sqlalchemy.orm import Session

from app.core import audit
from app.core.config import settings
from app.core.errors import api_error
from app.models.claim import Claim
from app.models.claim_message import ClaimMessage
from app.models.claim_status_history import ClaimStatusHistory
from app.models.enums import ClaimStatus, ItemStatus
from app.models.handover_token import HandoverToken
from app.models.item import Item
from app.models.user import User
from app.schemas.handover import HandoverConfirmResult, HandoverScanResult, HandoverState, HandoverStatus
from app.schemas.user import UserSummary
from app.services import authz, claims, privacy, student_ids
from app.services import email as notifications
from app.services.common import utcnow

PREFIX = "CLF2"
MESSAGE_TEXT = "Your pickup QR code is ready. Show it at the lost-and-found desk together with your student ID."
HANDOVER_NOTE = "Item handed over (QR code scanned, student ID verified)"
INVALID_MESSAGE = "This QR code is not valid."


# ---- token ---------------------------------------------------------------------------------------------------

def _mac(message: str) -> bytes:
    return hmac.new(settings.QR_SIGNING_SECRET.encode(), f"handover:{message}".encode(), hashlib.sha256).digest()


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def new_handle() -> str:
    return secrets.token_urlsafe(16)  # 128 random bits


def encode(handle: str, expires_at: datetime) -> str:
    exp = int(_aware(expires_at).timestamp())
    sig = base64.urlsafe_b64encode(_mac(f"{PREFIX}.{handle}.{exp}")).decode().rstrip("=")
    return f"{PREFIX}.{handle}.{exp}.{sig}"


def decode(raw: str) -> str | None:
    """The handle of a genuine code, or None for anything malformed, forged or altered. Constant-time compare."""
    if not raw or len(raw) > 300 or not raw.isascii():
        return None
    parts = raw.strip().split(".")
    if len(parts) != 4 or parts[0] != PREFIX or not parts[2].isdigit():
        return None
    _, handle, exp, sig = parts
    expected = base64.urlsafe_b64encode(_mac(f"{PREFIX}.{handle}.{exp}")).decode().rstrip("=")
    return handle if hmac.compare_digest(sig.encode(), expected.encode()) else None


def _token_by_handle(db: Session, handle: str, *, lock: bool = False) -> HandoverToken | None:
    stmt = select(HandoverToken).where(HandoverToken.handle == handle)
    if lock:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    return db.scalar(stmt)


def _latest(db: Session, claim_id: uuid.UUID) -> HandoverToken | None:
    return db.scalar(select(HandoverToken).where(HandoverToken.claim_id == claim_id).order_by(HandoverToken.issued_at.desc(), HandoverToken.id.desc()).limit(1))


def _eligible(claim: Claim, item: Item | None) -> bool:
    return claim.claim_status == ClaimStatus.APPROVED and item is not None and item.item_status == ItemStatus.CLAIMED and item.deleted_at is None


def _state(token: HandoverToken | None, claim: Claim, item: Item | None, now: datetime) -> HandoverState:
    if token is None:
        return "not_sent"
    if token.redeemed_at is not None:
        return "redeemed"
    if token.revoked_at is not None:
        return "revoked"
    if _aware(token.expires_at) <= now:
        return "expired"
    return "active" if _eligible(claim, item) else "inactive"


def revoke_open(db: Session, claim_id: uuid.UUID, actor: User, now: datetime, *, reason: str) -> int:
    """Revoke the claim's open code, if any. The caller commits and holds the item lock."""
    rows = list(db.scalars(select(HandoverToken).where(HandoverToken.claim_id == claim_id, HandoverToken.redeemed_at.is_(None), HandoverToken.revoked_at.is_(None))))
    for token in rows:
        token.revoked_at, token.revoked_by_user_id = now, actor.id
        audit.record("handover_qr_revoked", actor.id, "claim", claim_id, token_id=token.id, reason=reason)
    return len(rows)


# ---- status (claimant and staff) -----------------------------------------------------------------------------

def status_for(db: Session, viewer: User, claim_id: uuid.UUID) -> HandoverStatus:
    claim = claims.get_for(db, viewer, claim_id)
    item = db.get(Item, claim.item_id)
    token = _latest(db, claim.id)
    state = _state(token, claim, item, utcnow())
    show_code = state == "active" and claim.claimant_user_id == viewer.id
    return HandoverStatus(
        claim_id=claim.id,
        state=state,
        token_id=token.id if token else None,
        issued_at=token.issued_at if token else None,
        expires_at=token.expires_at if token else None,
        qr_token=encode(token.handle, token.expires_at) if show_code and token else None,
    )


# ---- send ----------------------------------------------------------------------------------------------------

def send(db: Session, admin: User, claim_id: uuid.UUID) -> tuple[HandoverStatus, list]:
    claim = claims._load(db, claim_id)
    authz.forbid_staff_conflict(db, admin, claim, action="handover_qr_send")  # before any lock or change
    item = claims._lock_item(db, claim.item_id)
    claim = claims._load(db, claim_id, lock=True)
    if not _eligible(claim, item):
        audit.record("handover_qr_send_refused", admin.id, "claim", claim.id, outcome="not_eligible")
        raise api_error(409, "A pickup QR code can only be sent for an approved claim that is waiting for pickup.", reason="claim_not_eligible")

    now = utcnow()  # keep microseconds: "the newest code" is decided by issued_at, so two sends in one second must not tie
    replaced = revoke_open(db, claim.id, admin, now, reason="replaced")
    db.flush()  # free the "one open code per claim" slot before inserting the new one
    token = HandoverToken(claim_id=claim.id, handle=new_handle(), issued_by_user_id=admin.id, issued_at=now, expires_at=now + timedelta(hours=settings.HANDOVER_TOKEN_TTL_HOURS))
    db.add(token)
    db.flush()
    db.add(ClaimMessage(claim_id=claim.id, sender_user_id=admin.id, content=MESSAGE_TEXT, kind="handover_qr", handover_token_id=token.id))
    claimant = db.get(User, claim.claimant_user_id)
    emails = []
    if claimant is not None and claimant.is_active and claimant.deleted_at is None:
        emails.append(notifications.handover_qr_sent(claimant.email, privacy.display_title(item)))
    result = HandoverStatus(claim_id=claim.id, state="active", token_id=token.id, issued_at=token.issued_at, expires_at=token.expires_at)  # no code for staff
    db.commit()
    audit.record("handover_qr_issued", admin.id, "claim", claim.id, token_id=token.id, expires_at=token.expires_at.isoformat(), replaced=bool(replaced) or None)
    return result, emails


# ---- scan and confirm ----------------------------------------------------------------------------------------

def _refuse(db: Session, admin: User, action: str, claim_id, token: HandoverToken | None, outcome: str, error: HTTPException) -> NoReturn:
    db.rollback()
    audit.record(action, admin.id, "claim", claim_id, token_id=token.id if token else None, outcome=outcome)
    if outcome == "expired":
        audit.record("handover_qr_expired", admin.id, "claim", claim_id, token_id=token.id if token else None)
    raise error


def _check_usable(db: Session, admin: User, action: str, token: HandoverToken, claim: Claim, item: Item | None, now: datetime) -> None:
    if token.redeemed_at is not None:
        _refuse(db, admin, action, claim.id, token, "already_redeemed", api_error(409, "This QR code was already used. The item was handed over.", reason="already_redeemed"))
    if token.revoked_at is not None:
        _refuse(db, admin, action, claim.id, token, "revoked", api_error(409, "This QR code was replaced or cancelled. Ask the student for the newest one.", reason="revoked"))
    if _aware(token.expires_at) <= now:
        _refuse(db, admin, action, claim.id, token, "expired", api_error(410, "This QR code has expired. Staff must send a new one.", reason="expired"))
    if not _eligible(claim, item):
        _refuse(db, admin, action, claim.id, token, "not_eligible", api_error(409, "This claim is not approved and waiting for pickup.", reason="claim_not_eligible"))


def _resolve(db: Session, admin: User, action: str, raw: str, claim_id: uuid.UUID | None = None) -> HandoverToken:
    handle = decode(raw)
    token = _token_by_handle(db, handle) if handle else None
    if token is None or (claim_id is not None and token.claim_id != claim_id):
        _refuse(db, admin, action, claim_id, None, "invalid", api_error(400, INVALID_MESSAGE, reason="invalid"))
    return token


def scan(db: Session, admin: User, raw: str) -> HandoverScanResult:
    """Look up what a scanned code belongs to. Read-only: never releases the item."""
    token = _resolve(db, admin, "handover_scan_refused", raw)
    claim = claims._load(db, token.claim_id)
    authz.forbid_staff_conflict(db, admin, claim, action="handover_scan")
    item = db.get(Item, claim.item_id)
    _check_usable(db, admin, "handover_scan_refused", token, claim, item, utcnow())
    claimant = db.get(User, claim.claimant_user_id)
    audit.record("handover_scanned", admin.id, "claim", claim.id, token_id=token.id)
    return HandoverScanResult(
        token_id=token.id,
        claim_id=claim.id,
        claim_status=claim.claim_status,
        expires_at=token.expires_at,
        item=claims.item_summary(item, admin),
        claimant=UserSummary.model_validate(claimant) if claimant else None,
    )


def confirm(db: Session, admin: User, claim_id: uuid.UUID, raw: str, id_verified: bool) -> tuple[HandoverConfirmResult, list]:
    action = "handover_confirm_refused"
    token = _resolve(db, admin, action, raw, claim_id)
    claim = claims._load(db, claim_id)
    authz.forbid_staff_conflict(db, admin, claim, action="handover_confirm")  # before any lock or change
    if not id_verified:
        _refuse(db, admin, action, claim.id, token, "id_not_verified", api_error(422, "Confirm that you checked the student's physical ID before handing over the item.", reason="id_not_verified"))

    item = claims._lock_item(db, claim.item_id)
    claim = claims._load(db, claim_id, lock=True)
    token = _token_by_handle(db, token.handle, lock=True)
    now = utcnow()
    _check_usable(db, admin, action, token, claim, item, now)

    redeemed = cast(
        CursorResult,
        db.execute(
            update(HandoverToken)
            .where(HandoverToken.id == token.id, HandoverToken.redeemed_at.is_(None), HandoverToken.revoked_at.is_(None), HandoverToken.expires_at > now)
            .values(redeemed_at=now, redeemed_by_user_id=admin.id, id_verified_at=now)
            .execution_options(synchronize_session=False)  # the WHERE is decided by the database, not re-evaluated in Python
        ),
    )
    if redeemed.rowcount != 1:
        _refuse(db, admin, action, claim.id, token, "already_redeemed", api_error(409, "This QR code was already used. The item was handed over.", reason="already_redeemed"))

    complete(db, admin, claim, item, now, HANDOVER_NOTE)
    db.flush()
    claimant = db.get(User, claim.claimant_user_id)
    result = HandoverConfirmResult(claim=claims.to_response(claim, admin, item, claimant), item_status=item.item_status, confirmed_at=now)
    emails = [notifications.handover_confirmed(claimant.email, privacy.display_title(item))] if claimant else []
    db.commit()
    audit.record("handover_confirmed", admin.id, "claim", claim.id, item_id=item.id, token_id=token.id, via="qr", id_verified=True, at=now.isoformat())
    if claimant is not None:
        student_ids.verified_at_handover(db, admin.id, claimant.id, claimant.student_id)
    return result, emails


def complete(db: Session, admin: User, claim: Claim, item: Item, now: datetime, note: str) -> None:
    """The state change of a handover: claim closed, item resolved, history row. The caller holds the item and
    claim locks and commits."""
    db.add(ClaimStatusHistory(claim_id=claim.id, previous_status=claim.claim_status, new_status=ClaimStatus.CLOSED, changed_by_user_id=admin.id, note=note))
    claim.claim_status = ClaimStatus.CLOSED
    claim.resolved_at = now
    item.item_status = ItemStatus.RESOLVED
    item.resolved_at, item.resolved_by_user_id = now, admin.id
