import uuid

from app.schemas.common import ORMModel, UtcDatetime
from app.schemas.user import UserSummary


class ConversationSummary(ORMModel):
    """One claim's message thread as shown in the inbox. `claimant` is set for administrators only."""

    claim_id: uuid.UUID
    item_id: uuid.UUID
    item_title: str
    claim_status: str
    unread_count: int
    last_message_at: UtcDatetime
    last_message_preview: str
    last_message_from_me: bool
    claimant: UserSummary | None = None
