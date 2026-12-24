"""GET /api/v1/auth/me — the verified caller's local profile and role.

No local record yet for this Clerk user: the endpoint CREATES one (lazy provisioning) with
role "student". Reason: there is no registration endpoint, so a student's first
authenticated request is the only moment their local record can come into being
(implementation-plan.md Phase 4, "synchronize Clerk user profile to local users table on
first authenticated request"). Email, name and student ID come from the Clerk Backend API,
never from the request. The role is never taken from the token or from Clerk metadata.

Administrators (security-design.md §6.1): the new record gets role "administrator" only when the
verified Clerk email has a pending, unexpired invitation. An administrator creates invitations in
the portal; the first one is created with `python -m app.cli create-admin`. This is checked when
the record is created and again for an existing student whose address is invited later.

`resolve_current_user` is shared with app/api/deps.py, so every protected route provisions
and checks the account the same way.
"""

import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.clerk_auth import get_clerk_user_id
from app.core import audit
from app.core.database import get_db
from app.core.rate_limit import enforce_account_limit, enforce_provision_limit
from app.models.user import ROLE_ADMINISTRATOR, ROLE_STUDENT, User
from app.schemas.user import UserProfileResponse
from app.services import administrators, clerk_users

logger = logging.getLogger(__name__)
router = APIRouter()


def _find(db: Session, clerk_user_id: str) -> User | None:
    return db.scalar(select(User).where(User.clerk_user_id == clerk_user_id))


def _provision(db: Session, clerk_user_id: str) -> User:
    enforce_provision_limit(clerk_user_id)  # each attempt calls the Clerk API, which has its own quota
    try:
        profile = clerk_users.fetch_clerk_profile(clerk_user_id)
    except clerk_users.ClerkUnavailable as exc:
        logger.error("Cannot provision %s: %s", clerk_user_id, exc)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Your profile could not be set up right now. Try again shortly.") from exc
    except clerk_users.ClerkUserHasNoVerifiedEmail:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "A verified email address is required to use this system.") from None

    # Administrator only when the verified address has a pending, unexpired invitation. Invitations
    # are created by an administrator (/admin/administrators) or, for the very first one, with
    # `python -m app.cli create-admin`. The role is never taken from Clerk or the request.
    invitation = administrators.pending_invitation(db, profile.email)
    role = ROLE_ADMINISTRATOR if invitation is not None else ROLE_STUDENT
    if role == ROLE_STUDENT and not profile.student_id:
        # A parallel first request may have used the invitation while this one waited for its lock.
        existing = _find(db, clerk_user_id)
        if existing:
            return existing
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "A valid student ID (6 to 10 digits) is required to register. Contact the campus lost-and-found office.",
        )

    user = User(
        id=uuid.uuid4(),
        clerk_user_id=profile.clerk_user_id,
        email=profile.email,
        role=role,
        first_name=profile.first_name or (invitation.first_name if invitation else None),
        last_name=profile.last_name or (invitation.last_name if invitation else None),
        student_id=profile.student_id,
    )
    db.add(user)
    try:
        if invitation is not None:
            administrators.mark_accepted(invitation, user)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        existing = _find(db, clerk_user_id)
        if existing:
            return existing
        logger.warning("Provisioning conflict for %s: %s", clerk_user_id, str(exc.orig).splitlines()[0] if exc.orig else "integrity error")
        raise HTTPException(status.HTTP_409_CONFLICT, "This email or student ID is already linked to another account. Contact the campus lost-and-found office.") from None
    db.refresh(user)
    if role == ROLE_ADMINISTRATOR:
        audit.record("admin_promoted", user.id, "user", user.id, via="invitation")
    logger.info("Provisioned local user %s (role %s) for Clerk user %s", user.id, user.role, clerk_user_id)
    return user


def resolve_current_user(db: Session, clerk_user_id: str) -> User:
    """The active local user for a verified Clerk ID, provisioning it on first sight. 403 if
    the account is deactivated or soft-deleted."""
    enforce_account_limit(clerk_user_id)
    user = _find(db, clerk_user_id) or _provision(db, clerk_user_id)
    administrators.promote_if_invited(db, user)
    if not user.is_active or user.deleted_at is not None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account is deactivated.")
    return user


@router.get("/auth/me", response_model=UserProfileResponse, tags=["Auth"])
def get_me(
    clerk_user_id: str = Depends(get_clerk_user_id),
    db: Session = Depends(get_db),
) -> UserProfileResponse:
    return UserProfileResponse.from_user(resolve_current_user(db, clerk_user_id))
