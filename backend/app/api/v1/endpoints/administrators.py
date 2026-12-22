"""/admin/administrators: add, list and change administrators. Every route is admin-only."""

import uuid

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.core.database import get_db
from app.core.rate_limit import user_rate_limit
from app.models.user import User
from app.schemas.administrators import (
    AdministratorAction,
    AdministratorInvite,
    AdministratorList,
    AdministratorResponse,
    InviteResult,
)
from app.services import administrators

router = APIRouter(prefix="/admin/administrators", tags=["Administrators"])
_admin_limit = Depends(user_rate_limit("admin", "RATE_LIMIT_ADMIN_PER_MINUTE"))


@router.get("", response_model=AdministratorList)
def list_administrators(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return administrators.list_all(db)


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=InviteResult,
    dependencies=[Depends(user_rate_limit("admin-invite", "RATE_LIMIT_WRITE_PER_MINUTE"))],
)
def add_administrator(body: AdministratorInvite, response: Response, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Invite an address, or promote the existing account that has it (then 200, not 201)."""
    result = administrators.invite_or_promote(db, admin, body)
    if result.outcome == "promoted":
        response.status_code = status.HTTP_200_OK
    return result


@router.delete("/invitations/{invitation_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[_admin_limit])
def revoke_invitation(invitation_id: uuid.UUID, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    administrators.revoke_invitation(db, admin, invitation_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/{user_id}", response_model=AdministratorResponse, dependencies=[_admin_limit])
def change_administrator(user_id: uuid.UUID, body: AdministratorAction, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """`deactivate`, `reactivate` or `demote` (to student). 409 if it would leave no active administrator."""
    return administrators.act(db, admin, user_id, body)
