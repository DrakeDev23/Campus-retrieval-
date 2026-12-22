"""/users: own profile, own reports and claims, admin user directory (api-design.md §6.1)."""

import uuid

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_admin
from app.api.pagination import PageParams, page_params
from app.core.database import get_db
from app.core.rate_limit import user_rate_limit
from app.models.enums import ClaimStatus, ReportStatus, Role
from app.models.user import User
from app.schemas.common import Page
from app.schemas.user import UserProfileResponse, UserProfileUpdate, UserStatusUpdate
from app.services import accounts, claims, reports
from app.services.common import forbidden, is_admin, lock_account, not_found

router = APIRouter(tags=["Users"])
_list_limit = Depends(user_rate_limit("search", "RATE_LIMIT_SEARCH_PER_MINUTE"))
_admin_limit = Depends(user_rate_limit("admin", "RATE_LIMIT_ADMIN_PER_MINUTE"))
_change_limit = Depends(user_rate_limit("profile", "RATE_LIMIT_WRITE_PER_MINUTE"))


@router.get("/users/me", response_model=UserProfileResponse)
def get_me(user: User = Depends(get_current_user)):
    return UserProfileResponse.from_user(user)


@router.patch("/users/me", response_model=UserProfileResponse, dependencies=[_change_limit])
def update_me(body: UserProfileUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user = lock_account(db, user.id)  # a parallel account deletion must not get the name written back
    for name in body.model_fields_set:
        setattr(user, name, getattr(body, name))
    db.commit()
    return UserProfileResponse.from_user(user)


@router.delete("/users/me", status_code=status.HTTP_204_NO_CONTENT, dependencies=[_change_limit])
def delete_me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Anonymise and close the caller's own account (data deletion flow)."""
    accounts.delete_account(db, user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/users/me/reports", response_model=Page, dependencies=[_list_limit])
def my_reports(
    report_status: ReportStatus | None = Query(None, alias="status"),
    paging: PageParams = Depends(page_params),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows, total = reports.list_reports(db, user_id=user.id, report_status=report_status, page=paging.page, page_size=paging.page_size)
    return reports.to_page(db, rows, user, paging.page, paging.page_size, total)


@router.get("/users/me/claims", response_model=Page, dependencies=[_list_limit])
def my_claims(
    claim_status: ClaimStatus | None = Query(None, alias="status"),
    paging: PageParams = Depends(page_params),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return claims.list_for_user(db, user, claim_status=claim_status, page=paging.page, page_size=paging.page_size)


@router.get("/users", response_model=Page[UserProfileResponse], dependencies=[_list_limit])
def list_users(
    role: Role | None = None,
    paging: PageParams = Depends(page_params),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    stmt = select(User).where(User.deleted_at.is_(None))
    if role is not None:
        stmt = stmt.where(User.role == role)
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = db.scalars(stmt.order_by(User.created_at.desc(), User.id).offset((paging.page - 1) * paging.page_size).limit(paging.page_size))
    return Page(items=[UserProfileResponse.from_user(u) for u in rows], page=paging.page, page_size=paging.page_size, total=total)


@router.patch("/users/{user_id}/status", response_model=UserProfileResponse, dependencies=[_admin_limit])
def set_user_status(user_id: uuid.UUID, body: UserStatusUpdate, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Deactivate or reactivate an account. Deactivation withdraws the user's pending claims."""
    return UserProfileResponse.from_user(accounts.set_active(db, admin, user_id, body.is_active))


@router.get("/users/{user_id}", response_model=UserProfileResponse)
def get_user(user_id: uuid.UUID, viewer: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not is_admin(viewer) and viewer.id != user_id:
        raise forbidden("user", user_id)
    user = db.get(User, user_id)
    if user is None or user.deleted_at is not None:
        raise not_found("user", user_id)
    return UserProfileResponse.from_user(user)
