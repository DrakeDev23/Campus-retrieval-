"""QR handover (api-design.md §6.10): send the code through the claim thread, scan it, review, confirm."""

import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_admin
from app.api.v1.endpoints._helpers import queue_emails
from app.core.database import get_db
from app.core.rate_limit import user_rate_limit
from app.models.user import User
from app.schemas.handover import HandoverConfirm, HandoverConfirmResult, HandoverScanRequest, HandoverScanResult, HandoverStatus
from app.services import handover

router = APIRouter(tags=["QR handover"])
_NO_STORE = {"Cache-Control": "no-store"}
_write_limit = Depends(user_rate_limit("handover", "RATE_LIMIT_WRITE_PER_MINUTE"))


@router.get("/claims/{claim_id}/handover", response_model=HandoverStatus)
def handover_status(claim_id: uuid.UUID, response: Response, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    response.headers.update(_NO_STORE)
    return handover.status_for(db, user, claim_id)


@router.post("/claims/{claim_id}/handover/send", status_code=status.HTTP_201_CREATED, response_model=HandoverStatus, dependencies=[_write_limit])
def send_handover_qr(claim_id: uuid.UUID, background: BackgroundTasks, response: Response, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    response.headers.update(_NO_STORE)
    result, emails = handover.send(db, admin, claim_id)
    queue_emails(background, emails, db)
    return result


@router.post("/handover/scan", response_model=HandoverScanResult, dependencies=[_write_limit])
def scan_handover_qr(body: HandoverScanRequest, response: Response, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    response.headers.update(_NO_STORE)
    return handover.scan(db, admin, body.token)


@router.post("/claims/{claim_id}/handover/confirm", response_model=HandoverConfirmResult, dependencies=[_write_limit])
def confirm_handover(claim_id: uuid.UUID, body: HandoverConfirm, background: BackgroundTasks, response: Response, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    response.headers.update(_NO_STORE)
    result, emails = handover.confirm(db, admin, claim_id, body.token, body.id_verified)
    queue_emails(background, emails, db)
    return result
