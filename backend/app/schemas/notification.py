import uuid

from app.schemas.common import ORMModel, UtcDatetime


class ClaimMessageNotification(ORMModel):
    claim_id: uuid.UUID
    item_id: uuid.UUID
    item_title: str
    unread_count: int
    latest_message_at: UtcDatetime


class NotificationList(ORMModel):
    unread_count: int
    items: list[ClaimMessageNotification]
