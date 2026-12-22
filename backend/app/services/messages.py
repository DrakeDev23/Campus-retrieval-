"""Private claim threads (implementation-plan.md Phase 10, security-design.md §10).

Only the claimant and administrators may read or post. Everyone else gets 403, checked
before any message is loaded.
"""

import uuid

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.pagination import MessageWindow
from app.models.claim_message import ClaimMessage
from app.models.claim_thread_read import ClaimThreadRead
from app.models.enums import ClaimStatus
from app.models.item import Item
from app.models.user import User
from app.schemas.claim_message import MessageCreate, MessageResponse
from app.services import authz, claims, privacy
from app.services import email as notifications
from app.services.common import conflict, is_admin, message_window, users_by_id

_CLOSED_THREAD_STATUSES = {ClaimStatus.WITHDRAWN, ClaimStatus.CLOSED}


def _response(message: ClaimMessage, sender: User | None) -> MessageResponse:
    return MessageResponse(
        id=message.id,
        claim_id=message.claim_id,
        sender_user_id=message.sender_user_id,
        sender_role=sender.role if sender else "unknown",
        content=message.content,
        kind=message.kind,
        handover_token_id=message.handover_token_id,
        created_at=message.created_at,
    )


def _mark_read(db: Session, viewer: User, claim_id: uuid.UUID, read_up_to) -> None:
    """Moves the viewer's read position forward to the newest message they were just shown."""
    marker = db.get(ClaimThreadRead, (claim_id, viewer.id))
    if marker is None:
        db.add(ClaimThreadRead(claim_id=claim_id, user_id=viewer.id, last_read_at=read_up_to))
    elif _naive(read_up_to) > _naive(marker.last_read_at):
        marker.last_read_at = read_up_to
    else:
        return
    try:
        db.commit()
    except IntegrityError:
        # A parallel request for the same thread created the marker first. Its position is as good as ours.
        db.rollback()


def _naive(value):
    return value.replace(tzinfo=None) if value.tzinfo else value


def list_messages(db: Session, viewer: User, claim_id: uuid.UUID, window: MessageWindow = MessageWindow()) -> list[MessageResponse]:
    claim = claims.get_for(db, viewer, claim_id)
    rows = message_window(db, ClaimMessage, ClaimMessage.claim_id == claim.id, window)
    senders = users_by_id(db, (m.sender_user_id for m in rows))
    if rows and window.before is None:
        _mark_read(db, viewer, claim.id, max(m.created_at for m in rows))
    return [_response(m, senders.get(m.sender_user_id)) for m in rows]


def post_message(db: Session, viewer: User, claim_id: uuid.UUID, body: MessageCreate) -> tuple[MessageResponse, list]:
    """Returns the message and the emails to send. Only an administrator's message notifies the
    claimant; the body is never put in the email (security-design.md §11)."""
    claim = claims.get_for(db, viewer, claim_id)
    if is_admin(viewer):
        authz.forbid_staff_conflict(db, viewer, claim, action="claim_message")
    if claim.claim_status in _CLOSED_THREAD_STATUSES:
        raise conflict(f"This claim is {claim.claim_status}; its message thread is closed.")
    message = ClaimMessage(claim_id=claim.id, sender_user_id=viewer.id, content=body.content)
    db.add(message)
    db.commit()
    emails = []
    if is_admin(viewer):
        claimant = db.get(User, claim.claimant_user_id)
        item = db.get(Item, claim.item_id)
        if claimant is not None and claimant.is_active and claimant.deleted_at is None and item is not None:
            emails.append(notifications.claim_message_received(claimant.email, privacy.display_title(item)))
    return _response(message, viewer), emails
