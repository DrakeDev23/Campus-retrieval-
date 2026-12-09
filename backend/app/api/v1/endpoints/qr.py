"""GET /claims/{claim_id}/qr: informational pickup card (api-design.md §6.8, §8.9).
Automated redemption (POST /claims/redeem) is deferred from the MVP and not implemented."""

import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.item import Item
from app.models.user import User
from app.schemas.qr import QrReferenceResponse
from app.services import claims, qr

router = APIRouter(tags=["QR codes"])


@router.get("/claims/{claim_id}/qr", response_model=QrReferenceResponse)
def claim_qr(claim_id: uuid.UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    claim = claims.get_for(db, user, claim_id)
    return qr.pickup_card(claim, db.get(Item, claim.item_id), user)
