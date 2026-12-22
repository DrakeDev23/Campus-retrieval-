"""/claims (api-design.md §6.5, §7.4, §7.5, §7.5c)."""

import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_admin, require_student
from app.api.v1.endpoints._helpers import queue_emails
from app.core.database import get_db
from app.core.rate_limit import user_rate_limit
from app.models.item import Item
from app.models.user import User
from app.schemas.claim import (
    ClaimAdminResponse,
    ClaimCreate,
    ClaimPublicResponse,
    ClaimReview,
    ClaimReviewResult,
    ClaimStatusHistoryAdminResponse,
    ClaimStatusHistoryPublicResponse,
)
from app.services import claims
from app.services.common import users_by_id

router = APIRouter(tags=["Claims"])
_admin_limit = Depends(user_rate_limit("admin", "RATE_LIMIT_ADMIN_PER_MINUTE"))
_change_limit = Depends(user_rate_limit("claim_change", "RATE_LIMIT_WRITE_PER_MINUTE"))
ClaimOut = ClaimAdminResponse | ClaimPublicResponse


@router.post(
    "/claims",
    status_code=status.HTTP_201_CREATED,
    response_model=ClaimPublicResponse,
    dependencies=[Depends(user_rate_limit("claim", "RATE_LIMIT_WRITE_PER_MINUTE"))],
)
def submit_claim(body: ClaimCreate, background: BackgroundTasks, student: User = Depends(require_student), db: Session = Depends(get_db)):
    claim, item, emails = claims.create(db, student, body)
    queue_emails(background, emails, db)
    return claims.to_response(claim, student, item)


@router.get("/claims/{claim_id}", response_model=ClaimOut)
def get_claim(claim_id: uuid.UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    claim = claims.get_for(db, user, claim_id)
    return claims.to_response(claim, user, db.get(Item, claim.item_id), users_by_id(db, [claim.claimant_user_id]).get(claim.claimant_user_id))


@router.patch("/claims/{claim_id}/withdraw", response_model=ClaimPublicResponse, dependencies=[_change_limit])
def withdraw_claim(claim_id: uuid.UUID, student: User = Depends(require_student), db: Session = Depends(get_db)):
    claim = claims.withdraw(db, student, claim_id)
    return claims.to_response(claim, student, db.get(Item, claim.item_id))


@router.patch("/claims/{claim_id}/review", response_model=ClaimReviewResult, dependencies=[_admin_limit])
def review_claim(claim_id: uuid.UUID, body: ClaimReview, background: BackgroundTasks, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    claim, item, competing, emails = claims.review(db, admin, claim_id, body)
    queue_emails(background, emails, db)
    claimant = users_by_id(db, [claim.claimant_user_id]).get(claim.claimant_user_id)
    return ClaimReviewResult(
        claim=claims.to_response(claim, admin, item, claimant),
        item_status=item.item_status,
        auto_rejected_claim_ids=[c.id for c in competing],
    )


@router.get(
    "/claims/{claim_id}/status-history",
    response_model=list[ClaimStatusHistoryAdminResponse] | list[ClaimStatusHistoryPublicResponse],
)
def claim_history(claim_id: uuid.UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return claims.history(db, user, claim_id)
