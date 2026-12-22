import uuid

from app.schemas.common import CleanText, ORMModel, RequestModel, UtcDatetime


class MessageCreate(RequestModel):
    content: CleanText(1, 2000)


class MessageResponse(ORMModel):
    id: uuid.UUID
    claim_id: uuid.UUID
    sender_user_id: uuid.UUID
    sender_role: str
    content: str
    kind: str = "text"
    handover_token_id: uuid.UUID | None = None
    created_at: UtcDatetime
