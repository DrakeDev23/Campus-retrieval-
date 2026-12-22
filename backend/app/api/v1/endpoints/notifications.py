"""/notifications: unread claim messages for the current user."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.user import User
from app.schemas.notification import NotificationList
from app.services import notifications

router = APIRouter(tags=["Notifications"])


@router.get("/notifications", response_model=NotificationList)
def list_notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return notifications.unread_claim_messages(db, user)
