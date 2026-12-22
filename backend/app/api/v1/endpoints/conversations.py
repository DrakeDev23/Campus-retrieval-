"""/conversations: the message inbox, one conversation per claim thread."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.pagination import PageParams, page_params
from app.core.database import get_db
from app.core.rate_limit import user_rate_limit
from app.models.user import User
from app.schemas.common import Page
from app.schemas.conversation import ConversationSummary
from app.services import conversations

router = APIRouter(tags=["Conversations"])
_list_limit = Depends(user_rate_limit("search", "RATE_LIMIT_SEARCH_PER_MINUTE"))


@router.get("/conversations", response_model=Page[ConversationSummary], dependencies=[_list_limit])
def list_conversations(paging: PageParams = Depends(page_params), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows, total, _ = conversations.list_conversations(db, user, page=paging.page, page_size=paging.page_size)
    return Page(items=rows, page=paging.page, page_size=paging.page_size, total=total)
