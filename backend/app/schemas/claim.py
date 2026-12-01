import uuid

from app.models.enums import ClaimStatus, ItemStatus, ReviewDecision
from app.schemas.common import CleanText, ORMModel, RequestModel, UtcDatetime
from app.schemas.user import UserSummary


class ClaimItemSummary(ORMModel):
    id: uuid.UUID
    title: str
    category: str
    item_status: ItemStatus
    location_found_or_lost: str | None


class ClaimPublicResponse(ORMModel):
    """Claimant view. Omits review_note and reviewer identity (api-design.md §15)."""

    id: uuid.UUID
    item_id: uuid.UUID
    claimant_user_id: uuid.UUID
    claim_status: ClaimStatus
    claim_message: str
    submitted_at: UtcDatetime
    reviewed_at: UtcDatetime | None
    resolved_at: UtcDatetime | None
    item: ClaimItemSummary | None = None


class ClaimAdminResponse(ClaimPublicResponse):
    reviewed_by_user_id: uuid.UUID | None
    review_note: str | None
    claimant: UserSummary | None = None
    pickup_reference: str | None = None


class ClaimCreate(RequestModel):
    item_id: uuid.UUID
    claim_message: CleanText(10, 2000)


class ClaimReview(RequestModel):
    decision: ReviewDecision
    review_note: CleanText(1, 2000) | None = None


class ClaimReviewResult(ORMModel):
    claim: ClaimAdminResponse
    item_status: ItemStatus
    auto_rejected_claim_ids: list[uuid.UUID]


class ClaimStatusHistoryPublicResponse(ORMModel):
    id: uuid.UUID
    claim_id: uuid.UUID
    previous_status: ClaimStatus | None
    new_status: ClaimStatus
    changed_at: UtcDatetime


class ClaimStatusHistoryAdminResponse(ClaimStatusHistoryPublicResponse):
    changed_by_user_id: uuid.UUID
    note: str | None
