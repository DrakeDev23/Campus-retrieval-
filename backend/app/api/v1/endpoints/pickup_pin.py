"""Pickup PIN endpoints (api-design.md §6.9)."""

import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_admin, require_student
from app.api.v1.endpoints._helpers import queue_emails
from app.core.config import settings
from app.core.database import get_db
from app.core.rate_limit import user_rate_limit
from app.models.user import User
from app.schemas.pickup_pin import PickupPinIssued, PickupPinStatus, PickupPinVerify, PickupVerificationResult
from app.services import pickup_pin



def _require_pin_enabled() -> None:
    """Transition flag: with PICKUP_PIN_ENABLED=false the legacy PIN endpoints do not exist (404)."""
    if not settings.PICKUP_PIN_ENABLED:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found.")


router = APIRouter(tags=["Pickup PIN"], dependencies=[Depends(_require_pin_enabled)])
_NO_STORE = {"Cache-Control": "no-store"}


@router.get("/claims/{claim_id}/pickup-pin", response_model=PickupPinStatus)
def pickup_pin_status(claim_id: uuid.UUID, response: Response, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    response.headers.update(_NO_STORE)
    return pickup_pin.status_for(db, user, claim_id)


@router.post(
    "/claims/{claim_id}/pickup-pin",
    status_code=status.HTTP_201_CREATED,
    response_model=PickupPinIssued,
    dependencies=[Depends(user_rate_limit("pickup_pin_issue", "RATE_LIMIT_WRITE_PER_MINUTE"))],
)
def issue_pickup_pin(claim_id: uuid.UUID, response: Response, student: User = Depends(require_student), db: Session = Depends(get_db)):
    response.headers.update(_NO_STORE)
    return pickup_pin.issue(db, student, claim_id)


@router.post(
    "/claims/{claim_id}/pickup-pin/verify",
    response_model=PickupVerificationResult,
    dependencies=[Depends(user_rate_limit("pickup_pin_verify", "RATE_LIMIT_WRITE_PER_MINUTE"))],
)
def verify_pickup_pin(
    claim_id: uuid.UUID,
    body: PickupPinVerify,
    background: BackgroundTasks,
    response: Response,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    response.headers.update(_NO_STORE)
    result, emails = pickup_pin.verify(db, admin, claim_id, body.pin)
    queue_emails(background, emails, db)
    return result
