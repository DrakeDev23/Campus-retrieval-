"""Private claim threads (implementation-plan.md Phase 10, security-design.md §10).

Only the claimant and administrators may read or post. Everyone else gets 403, checked
before any message is loaded.
"""

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.claim_message import ClaimMessage
from app.models.user import User
from app.schemas.claim_message import MessageCreate, MessageResponse
from app.services import claims
from app.services.common import users_by_id


def _response(message: ClaimMessage, sender: User | None) -> MessageResponse:
    return MessageResponse(
        id=message.id,
        claim_id=message.claim_id,
        sender_user_id=message.sender_user_id,
        sender_role=sender.role if sender else "unknown",
        content=message.content,
        created_at=message.created_at,
    )


def list_messages(db: Session, viewer: User, claim_id: uuid.UUID) -> list[MessageResponse]:
    claim = claims.get_for(db, viewer, claim_id)
    rows = list(
        db.scalars(select(ClaimMessage).where(ClaimMessage.claim_id == claim.id).order_by(ClaimMessage.created_at, ClaimMessage.id))
    )
    senders = users_by_id(db, (m.sender_user_id for m in rows))
    return [_response(m, senders.get(m.sender_user_id)) for m in rows]


def post_message(db: Session, viewer: User, claim_id: uuid.UUID, body: MessageCreate) -> MessageResponse:
    claim = claims.get_for(db, viewer, claim_id)
    message = ClaimMessage(claim_id=claim.id, sender_user_id=viewer.id, content=body.content)
    db.add(message)
    db.commit()
    return _response(message, viewer)
