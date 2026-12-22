"""/claims/{claim_id}/messages (api-design.md §6.6, §7.6)."""

import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.pagination import MessageWindow, message_window
from app.api.v1.endpoints._helpers import queue_emails
from app.core.database import get_db
from app.core.rate_limit import user_rate_limit
from app.models.user import User
from app.schemas.claim_message import MessageCreate, MessageResponse
from app.services import messages

router = APIRouter(tags=["Claim messages"])


@router.get("/claims/{claim_id}/messages", response_model=list[MessageResponse])
def list_messages(
    claim_id: uuid.UUID, window: MessageWindow = Depends(message_window), user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    return messages.list_messages(db, user, claim_id, window)


@router.post(
    "/claims/{claim_id}/messages",
    status_code=status.HTTP_201_CREATED,
    response_model=MessageResponse,
    dependencies=[Depends(user_rate_limit("message", "RATE_LIMIT_WRITE_PER_MINUTE"))],
)
def post_message(
    claim_id: uuid.UUID,
    body: MessageCreate,
    background: BackgroundTasks,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response, emails = messages.post_message(db, user, claim_id, body)
    queue_emails(background, emails, db)
    return response
