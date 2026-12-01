import uuid

from app.schemas.common import ORMModel, UtcDatetime


class QrReferenceResponse(ORMModel):
    """api-design.md §8.9. Informational only: there is no redemption endpoint."""

    claim_id: uuid.UUID
    item_id: uuid.UUID
    item_title: str
    qr_reference: str
    pickup_reference: str
    status: str = "informational_only"
    notice: str
    created_at: UtcDatetime
    expires_at: UtcDatetime
