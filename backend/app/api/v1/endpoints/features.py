"""/features: switches the frontend needs in order to show or hide screens."""

from fastapi import APIRouter, Depends

from app.api.deps import get_current_user
from app.core.config import settings
from app.models.user import User

router = APIRouter(tags=["Features"])


@router.get("/features")
def features(_: User = Depends(get_current_user)):
    return {"pickup_pin": settings.PICKUP_PIN_ENABLED}
