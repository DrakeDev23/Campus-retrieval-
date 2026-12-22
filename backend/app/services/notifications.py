"""Unread claim-message notifications: the conversations of `services.conversations` that have unread messages."""

from sqlalchemy.orm import Session

from app.models.user import User
from app.schemas.notification import ClaimMessageNotification, NotificationList
from app.services import conversations

_MAX_NOTIFICATIONS = 50


def unread_claim_messages(db: Session, viewer: User) -> NotificationList:
    rows, _, unread_total = conversations.list_conversations(db, viewer, page_size=_MAX_NOTIFICATIONS, unread_only=True)
    return NotificationList(
        unread_count=unread_total,
        items=[
            ClaimMessageNotification(
                claim_id=c.claim_id,
                item_id=c.item_id,
                item_title=c.item_title,
                unread_count=c.unread_count,
                latest_message_at=c.last_message_at,
            )
            for c in rows
        ],
    )
