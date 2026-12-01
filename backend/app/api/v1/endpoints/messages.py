"""/claims/{claim_id}/messages (api-design.md §6.6, §7.6)."""

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.user import User
from app.schemas.claim_message import MessageCreate, MessageResponse
from app.services import messages

router = APIRouter(tags=["Claim messages"])


@router.get("/claims/{claim_id}/messages", response_model=list[MessageResponse])
def list_messages(claim_id: uuid.UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return messages.list_messages(db, user, claim_id)


@router.post("/claims/{claim_id}/messages", status_code=status.HTTP_201_CREATED, response_model=MessageResponse)
def post_message(claim_id: uuid.UUID, body: MessageCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return messages.post_message(db, user, claim_id, body)
