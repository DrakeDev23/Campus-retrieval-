"""PIN handover verification (product-manager-specification.md DEV-106 / DEV-108).

Lifecycle
- The claimant of an approved claim (item `claimed`) asks for a PIN. A random 6-digit PIN is
  generated, only its salted, keyed scrypt digest is stored, and the PIN is returned once. Asking
  again supersedes the previous PIN (a lost PIN is replaced, never recovered). The failed-attempt
  counter and any running lockout carry over to the replacement, so replacing a PIN never buys
  extra attempts.
- At the counter an administrator submits the PIN for that claim. A correct PIN closes the claim,
  resolves the item and consumes the PIN in one transaction. A PIN works once.
- Five wrong PINs lock verification of that claim for 30 seconds. While locked, even the correct
  PIN is refused. Every attempt is stored in `pickup_pin_attempts`.
- A PIN expires `PICKUP_PIN_TTL_HOURS` after it was issued.

Concurrency: same lock order as the rest of the claim code (item row, then claim row, then PIN
row), so two verifications of one claim run one after another. The redemption itself is also a
conditional UPDATE (`redeemed_at IS NULL`) backed by a unique index, so it cannot happen twice
even where row locks do not exist (SQLite).

scrypt is the slow part, so it runs before the row locks are taken. The result is only used if,
under the locks, the PIN row is still the one that was hashed (same id and same hash). Whether the
attempt counts, is refused as locked or expired, or redeems is decided under the locks from the
current row, so moving the hashing out does not change any guarantee.

Transaction rules
- Everything the response and the e-mail need is built before the commit. After the commit
  nothing can fail the request, so "handover recorded" and "request succeeded" are the same fact.
- E-mails are returned to the caller and queued only after the commit.
- Failed attempts must survive the error response, so every refusal commits before it raises.

Key rotation: a stored hash is `scrypt$<key id>$<n>$<r>$<p>$<salt>$<digest>`. The key id selects the secret from
PICKUP_PIN_SECRET / PICKUP_PIN_PREVIOUS_SECRETS. Hashes written before key ids existed (6 fields) were keyed with
QR_SIGNING_SECRET and still verify with it.
"""

import hashlib
import hmac
import logging
import secrets
import uuid
from datetime import datetime, timedelta
from typing import NoReturn, cast

from fastapi import HTTPException
from sqlalchemy import CursorResult, select, update
from sqlalchemy.orm import Session

from app.core import audit
from app.core.config import settings
from app.core.errors import api_error
from app.models.claim import Claim
from app.models.claim_status_history import ClaimStatusHistory
from app.models.enums import ClaimStatus, ItemStatus, PinAttemptOutcome
from app.models.item import Item
from app.models.pickup_pin import PickupPin, PickupPinAttempt
from app.models.user import User
from app.schemas.pickup_pin import PickupPinIssued, PickupPinStatus, PickupVerificationResult, PinState
from app.services import authz, claims, privacy
from app.services import email as notifications
from app.services.common import conflict, forbidden, not_found, utcnow

logger = logging.getLogger(__name__)

MAX_ATTEMPTS = 5
LOCKOUT_SECONDS = 30
HANDOVER_NOTE = "Item handed over (pickup PIN verified)"

_SCRYPT_N, _SCRYPT_R, _SCRYPT_P = 2**14, 8, 1
_LEGACY_KEY_ID = "legacy"


def generate_pin() -> str:
    return f"{secrets.randbelow(10**6):06d}"


def _digest(pin: str, salt: bytes, n: int, r: int, p: int, secret: str) -> bytes:
    stretched = hashlib.scrypt(pin.encode(), salt=salt, n=n, r=r, p=p, dklen=32)
    # The server-side secret means a copy of the table alone cannot be brute-forced offline.
    return hmac.new(secret.encode(), b"pickup-pin:" + stretched, hashlib.sha256).digest()


def hash_pin(pin: str) -> str:
    salt = secrets.token_bytes(16)
    key_id, secret = settings.PICKUP_PIN_SECRET_ID, settings.PICKUP_PIN_SECRET
    digest = _digest(pin, salt, _SCRYPT_N, _SCRYPT_R, _SCRYPT_P, secret)
    return f"scrypt${key_id}${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}${salt.hex()}${digest.hex()}"


def check_pin(pin: str, stored: str) -> bool:
    parts = stored.split("$")
    if len(parts) == 6:  # written before key ids existed: keyed with the QR secret
        parts.insert(1, _LEGACY_KEY_ID)
    if len(parts) != 7 or parts[0] != "scrypt":
        return False
    _scheme, key_id, n, r, p, salt, digest = parts
    secret = settings.QR_SIGNING_SECRET if key_id == _LEGACY_KEY_ID else settings.pickup_pin_keys.get(key_id)
    if secret is None:
        # Configuration problem (a secret was dropped while PINs made with it were still valid). Fail closed.
        logger.error("pickup PIN hash uses key id %r, which is not configured", key_id)
        return False
    try:
        expected = bytes.fromhex(digest)
        actual = _digest(pin, bytes.fromhex(salt), int(n), int(r), int(p), secret)
    except ValueError:
        return False
    return hmac.compare_digest(actual, expected)


def _current(db: Session, claim_id: uuid.UUID, *, lock: bool = False) -> PickupPin | None:
    """The claim's open or redeemed PIN (superseded ones are history only)."""
    stmt = select(PickupPin).where(PickupPin.claim_id == claim_id, PickupPin.superseded_at.is_(None))
    if lock:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    return db.scalar(stmt)


def _eligible(claim: Claim, item: Item) -> bool:
    return claim.claim_status == ClaimStatus.APPROVED and item.item_status == ItemStatus.CLAIMED and item.deleted_at is None


def _aware(value: datetime) -> datetime:
    """SQLite returns naive datetimes; PostgreSQL returns aware ones. Stored values are UTC."""
    return value if value.tzinfo else value.replace(tzinfo=utcnow().tzinfo)


def _status(claim: Claim, item: Item, pin: PickupPin | None, now: datetime) -> PickupPinStatus:
    state: PinState
    if pin is not None and pin.redeemed_at is not None:
        state = "redeemed"
    elif not _eligible(claim, item):
        state = "unavailable"
    elif pin is None:
        state = "not_issued"
    elif pin.locked_until is not None and _aware(pin.locked_until) > now:
        state = "locked"
    elif _aware(pin.expires_at) <= now:
        state = "expired"
    else:
        state = "active"
    return PickupPinStatus(
        claim_id=claim.id,
        state=state,
        issued_at=pin.issued_at if pin else None,
        expires_at=pin.expires_at if pin else None,
        locked_until=pin.locked_until if pin and state == "locked" else None,
        redeemed_at=pin.redeemed_at if pin else None,
        attempts_remaining=max(0, MAX_ATTEMPTS - pin.failed_attempts) if pin and state == "active" else None,
        max_attempts=MAX_ATTEMPTS,
    )


def status_for(db: Session, viewer: User, claim_id: uuid.UUID) -> PickupPinStatus:
    claim = claims.get_for(db, viewer, claim_id)
    item = db.get(Item, claim.item_id)
    if item is None:
        raise not_found("item", claim.item_id)
    return _status(claim, item, _current(db, claim.id), utcnow())


def issue(db: Session, student: User, claim_id: uuid.UUID) -> PickupPinIssued:
    """Claimant only. Replaces any earlier unredeemed PIN."""
    claim = claims._load(db, claim_id)
    if claim.claimant_user_id != student.id:
        raise forbidden("claim", claim_id)
    pin = generate_pin()
    pin_hash = hash_pin(pin)  # slow: done before any row lock is taken
    item = claims._lock_item(db, claim.item_id)
    claim = claims._load(db, claim_id, lock=True)
    if not _eligible(claim, item):
        raise conflict("A pickup PIN is only available for an approved claim that is waiting for pickup.")
    previous = _current(db, claim.id, lock=True)
    if previous is not None and previous.redeemed_at is not None:
        raise conflict("This item was already handed over.")

    now = utcnow()
    carried_lock, carried_failures = None, 0
    if previous is not None:
        # A replacement inherits the counter and any running lockout: replacing a PIN gives no extra attempts.
        carried_failures = previous.failed_attempts
        if previous.locked_until is not None and _aware(previous.locked_until) > now:
            carried_lock = previous.locked_until
        previous.superseded_at = now
        db.flush()  # free the "one open PIN per claim" slot before inserting the replacement
    row = PickupPin(
        claim_id=claim.id,
        item_id=item.id,
        pin_hash=pin_hash,
        issued_at=now,
        expires_at=now + timedelta(hours=settings.PICKUP_PIN_TTL_HOURS),
        failed_attempts=carried_failures,
        locked_until=carried_lock,
    )
    db.add(row)
    db.flush()
    result = PickupPinIssued(**_status(claim, item, row, now).model_dump(), pin=pin, replaced_previous=previous is not None)
    db.commit()
    audit.record("pickup_pin_issued", student.id, "claim", claim.id, replaced=previous is not None)
    return result


def _refuse(db: Session, admin: User, claim_id: uuid.UUID, pin: PickupPin | None, outcome: PinAttemptOutcome, error: HTTPException) -> NoReturn:
    """Store the attempt (and any counter change already made) and then raise."""
    db.add(PickupPinAttempt(claim_id=claim_id, pickup_pin_id=pin.id if pin else None, admin_user_id=admin.id, outcome=outcome))
    db.commit()
    audit.record("pickup_pin_refused", admin.id, "claim", claim_id, outcome=outcome)
    raise error


def _locked_error(locked_until: datetime, now: datetime) -> HTTPException:
    wait = max(1, int((_aware(locked_until) - now).total_seconds() + 0.999))
    error = api_error(
        429,
        f"Too many incorrect PINs. Verification is locked for {wait} more second{'s' if wait != 1 else ''}.",
        reason="locked",
        retry_after_seconds=wait,
        locked_until=_aware(locked_until).isoformat(),
    )
    error.headers = {"Retry-After": str(wait)}
    return error


def verify(db: Session, admin: User, claim_id: uuid.UUID, submitted: str) -> tuple[PickupVerificationResult, list]:
    claim = claims._load(db, claim_id)
    authz.forbid_staff_conflict(db, admin, claim, action="pickup_pin_verify")  # before any hashing, lock or attempt record
    item_id = claim.item_id

    # Hash work first, without row locks. Only used below if the PIN row is unchanged.
    snapshot = _current(db, claim_id)
    precomputed = None
    if snapshot is not None and snapshot.redeemed_at is None:
        precomputed = (snapshot.id, snapshot.pin_hash, check_pin(submitted, snapshot.pin_hash))

    item = claims._lock_item(db, item_id)
    claim = claims._load(db, claim_id, lock=True)
    pin = _current(db, claim.id, lock=True)
    now = utcnow()
    outcome = PinAttemptOutcome

    if pin is None:
        _refuse(db, admin, claim.id, None, outcome.NOT_ISSUED, api_error(409, "The student has not generated a pickup PIN yet.", reason="pin_not_issued"))
    if pin.redeemed_at is not None:
        _refuse(db, admin, claim.id, pin, outcome.ALREADY_REDEEMED, api_error(409, "This pickup PIN was already used. The item was handed over.", reason="already_redeemed", redeemed_at=_aware(pin.redeemed_at).isoformat()))
    if not _eligible(claim, item):
        _refuse(db, admin, claim.id, pin, outcome.NOT_ELIGIBLE, api_error(409, "This claim is not approved and waiting for pickup.", reason="claim_not_eligible"))
    if pin.locked_until is not None and _aware(pin.locked_until) > now:
        _refuse(db, admin, claim.id, pin, outcome.LOCKED, _locked_error(pin.locked_until, now))
    if _aware(pin.expires_at) <= now:
        _refuse(db, admin, claim.id, pin, outcome.EXPIRED, api_error(410, "This pickup PIN has expired. The student must generate a new one.", reason="expired"))

    if precomputed is not None and precomputed[0] == pin.id and precomputed[1] == pin.pin_hash:
        matches = precomputed[2]
    else:  # replaced while we were hashing: hash against the current row, under the lock
        matches = check_pin(submitted, pin.pin_hash)

    if not matches:
        pin.failed_attempts += 1
        if pin.failed_attempts >= MAX_ATTEMPTS:
            pin.failed_attempts = 0
            pin.locked_until = now + timedelta(seconds=LOCKOUT_SECONDS)
            audit.record("pickup_pin_locked", admin.id, "claim", claim.id, seconds=LOCKOUT_SECONDS)
            error = _locked_error(pin.locked_until, now)
        else:
            remaining = MAX_ATTEMPTS - pin.failed_attempts
            error = api_error(400, "Incorrect PIN.", reason="invalid_pin", attempts_remaining=remaining)
        _refuse(db, admin, claim.id, pin, outcome.INVALID_PIN, error)

    # Redeem: the conditional UPDATE is the single point that decides who consumed the PIN.
    redeemed = cast(
        CursorResult,
        db.execute(
            update(PickupPin)
            .where(PickupPin.id == pin.id, PickupPin.redeemed_at.is_(None))
            .values(redeemed_at=now, redeemed_by_user_id=admin.id, failed_attempts=0, locked_until=None)
        ),
    )
    if redeemed.rowcount != 1:
        db.rollback()
        raise api_error(409, "This pickup PIN was already used. The item was handed over.", reason="already_redeemed")
    db.add(
        ClaimStatusHistory(claim_id=claim.id, previous_status=claim.claim_status, new_status=ClaimStatus.CLOSED, changed_by_user_id=admin.id, note=HANDOVER_NOTE)
    )
    claim.claim_status = ClaimStatus.CLOSED
    claim.resolved_at = now
    item.item_status = ItemStatus.RESOLVED
    item.resolved_at, item.resolved_by_user_id = now, admin.id
    db.add(PickupPinAttempt(claim_id=claim.id, pickup_pin_id=pin.id, admin_user_id=admin.id, outcome=outcome.SUCCESS))

    # Build everything the caller needs BEFORE committing. If any of this raises, the transaction is rolled back and
    # the handover is not recorded, so a reported failure is always a real failure.
    db.flush()
    claimant = db.get(User, claim.claimant_user_id)
    result = PickupVerificationResult(claim=claims.to_response(claim, admin, item, claimant), item_status=item.item_status, verified_at=now)
    emails = [notifications.handover_confirmed(claimant.email, privacy.display_title(item))] if claimant else []
    db.commit()
    audit.record("pickup_pin_verified", admin.id, "claim", claim.id, item_id=item.id)
    return result, emails
