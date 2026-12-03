"""GET /api/v1/auth/me — the verified caller's local profile and role.

No local record yet for this Clerk user: the endpoint CREATES one (lazy provisioning) with
role "student". Reason: there is no registration endpoint, so a student's first
authenticated request is the only moment their local record can come into being
(implementation-plan.md Phase 4, "synchronize Clerk user profile to local users table on
first authenticated request"). Email, name and student ID come from the Clerk Backend API,
never from the request. The role is never taken from the token or from Clerk metadata.

Administrator bootstrap (security-design.md §6.1): when the verified Clerk email equals
INITIAL_ADMIN_EMAIL, the new record gets role "administrator". This only happens when the
record is created; later role changes are made in the database.

`resolve_current_user` is shared with app/api/deps.py, so every protected route provisions
and checks the account the same way.
"""

import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.clerk_auth import get_clerk_user_id
from app.core.config import settings
from app.core.database import get_db
from app.models.user import ROLE_ADMINISTRATOR, ROLE_STUDENT, User
from app.schemas.user import UserProfileResponse
from app.services import clerk_users

logger = logging.getLogger(__name__)
router = APIRouter()


def _find(db: Session, clerk_user_id: str) -> User | None:
    return db.scalar(select(User).where(User.clerk_user_id == clerk_user_id))


def _initial_role(email: str) -> str:
    bootstrap = settings.INITIAL_ADMIN_EMAIL.strip().lower()
    return ROLE_ADMINISTRATOR if bootstrap and email == bootstrap else ROLE_STUDENT


def _provision(db: Session, clerk_user_id: str) -> User:
    try:
        profile = clerk_users.fetch_clerk_profile(clerk_user_id)
    except clerk_users.ClerkUnavailable as exc:
        logger.error("Cannot provision %s: %s", clerk_user_id, exc)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Your profile could not be set up right now. Try again shortly.") from exc
    except clerk_users.ClerkUserHasNoVerifiedEmail:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "A verified email address is required to use this system.") from None

    user = User(
        clerk_user_id=profile.clerk_user_id,
        email=profile.email,
        role=_initial_role(profile.email),
        first_name=profile.first_name,
        last_name=profile.last_name,
        student_id=profile.student_id,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = _find(db, clerk_user_id)
        if existing:
            return existing
        logger.warning("Provisioning conflict for %s (email or student ID already in use)", clerk_user_id)
        raise HTTPException(status.HTTP_409_CONFLICT, "This email or student ID is already linked to another account. Contact the campus lost-and-found office.") from None
    db.refresh(user)
    logger.info("Provisioned local user %s (role %s) for Clerk user %s", user.id, user.role, clerk_user_id)
    return user


def resolve_current_user(db: Session, clerk_user_id: str) -> User:
    """The active local user for a verified Clerk ID, provisioning it on first sight. 403 if
    the account is deactivated or soft-deleted."""
    user = _find(db, clerk_user_id) or _provision(db, clerk_user_id)
    if not user.is_active or user.deleted_at is not None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account is deactivated.")
    return user


@router.get("/auth/me", response_model=UserProfileResponse, tags=["Auth"])
def get_me(
    clerk_user_id: str = Depends(get_clerk_user_id),
    db: Session = Depends(get_db),
) -> UserProfileResponse:
    return UserProfileResponse.from_user(resolve_current_user(db, clerk_user_id))
