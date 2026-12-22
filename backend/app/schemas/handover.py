import uuid
from typing import Literal

from app.models.enums import ItemStatus
from app.schemas.claim import ClaimAdminResponse, ClaimItemSummary
from app.schemas.common import ORMModel, RequestModel, UtcDatetime
from app.schemas.user import UserSummary

HandoverState = Literal["not_sent", "active", "expired", "revoked", "redeemed", "inactive"]


class HandoverStatus(ORMModel):
    """Where a claim's pickup QR stands. `qr_token` is set only for the claimant, only while the code is active.
    Administrators never receive it: they scan the student's code, they do not hold copies."""

    claim_id: uuid.UUID
    state: HandoverState
    token_id: uuid.UUID | None = None
    issued_at: UtcDatetime | None = None
    expires_at: UtcDatetime | None = None
    qr_token: str | None = None


class HandoverScanRequest(RequestModel):
    token: str


class HandoverScanResult(ORMModel):
    """What staff review after scanning. Scanning changes nothing: the item is released only by `confirm`."""

    token_id: uuid.UUID
    claim_id: uuid.UUID
    claim_status: str
    expires_at: UtcDatetime
    item: ClaimItemSummary
    claimant: UserSummary | None


class HandoverConfirm(RequestModel):
    token: str
    id_verified: bool


class HandoverConfirmResult(ORMModel):
    claim: ClaimAdminResponse
    item_status: ItemStatus
    confirmed_at: UtcDatetime
