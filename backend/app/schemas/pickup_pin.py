import re
import uuid
from typing import Annotated, Literal

from pydantic import AfterValidator

from app.models.enums import ItemStatus
from app.schemas.claim import ClaimAdminResponse
from app.schemas.common import ORMModel, RequestModel, UtcDatetime

PinState = Literal["unavailable", "not_issued", "active", "locked", "expired", "redeemed"]


def _normalize_pin(value: str) -> str:
    """Accept the PIN as displayed ("582-901" or "582 901") but require exactly six digits."""
    digits = re.sub(r"[\s-]", "", value)
    if not re.fullmatch(r"[0-9]{6}", digits):
        raise ValueError("must be a 6-digit PIN")
    return digits


class PickupPinVerify(RequestModel):
    pin: Annotated[str, AfterValidator(_normalize_pin)]


class PickupPinStatus(ORMModel):
    """State of a claim's pickup PIN. Never contains the PIN or its hash."""

    claim_id: uuid.UUID
    state: PinState
    issued_at: UtcDatetime | None = None
    expires_at: UtcDatetime | None = None
    locked_until: UtcDatetime | None = None
    redeemed_at: UtcDatetime | None = None
    attempts_remaining: int | None = None
    max_attempts: int


class PickupPinIssued(PickupPinStatus):
    """Returned once, when the claimant generates a PIN. It cannot be shown again."""

    pin: str
    replaced_previous: bool


class PickupVerificationResult(ORMModel):
    claim: ClaimAdminResponse
    item_status: ItemStatus
    verified_at: UtcDatetime
