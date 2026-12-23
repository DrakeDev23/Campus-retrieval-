"""Student IDs: what the person typed at sign-up, and whether staff have seen the card.

There is no student list to check against, so an ID counts as proven only once staff compare it with the physical
card: an administrator marks it verified, or a handover with the ID check completes. An administrator can also correct
a number, or free one that was taken by the wrong person.

The number is also the Clerk username (`s<digits>`), and Clerk usernames are unique. So a change must reach Clerk too:
otherwise the real owner still could not sign up. Every change writes an `app.audit` line without the number itself.
"""

import logging
import secrets
import uuid

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core import audit
from app.core.errors import api_error
from app.models.user import User
from app.services import clerk_users
from app.services.common import conflict, lock_row, not_found, utcnow

logger = logging.getLogger(__name__)

TAKEN_MESSAGE = "Another account already uses this student ID. Correct or free it on that account first."


def _lock_other(db: Session, admin: User, user_id: uuid.UUID) -> User:
    if admin.id == user_id:
        raise conflict("You cannot verify or change your own student ID. Another administrator must do it.")
    user = lock_row(db, select(User).where(User.id == user_id).with_for_update(key_share=True).execution_options(populate_existing=True))
    if user is None or user.deleted_at is not None:
        db.rollback()
        raise not_found("user", user_id)
    return user


def set_verified(db: Session, admin: User, user_id: uuid.UUID, verified: bool) -> User:
    user = _lock_other(db, admin, user_id)
    if verified and not user.student_id:
        db.rollback()
        raise conflict("This account has no student ID on file. Add the number from the card first.")
    if verified == (user.student_id_verified_at is not None):
        db.rollback()
        return user
    user.student_id_verified_at = utcnow() if verified else None
    user.student_id_verified_by_user_id = admin.id if verified else None
    db.commit()
    audit.record("student_id_verified" if verified else "student_id_unverified", admin.id, "user", user.id, via="users")
    return user


def change(db: Session, admin: User, user_id: uuid.UUID, student_id: str | None) -> User:
    """Correct the number, or free it with None. The new number starts unverified.

    The row is written (which reserves the number here) before Clerk is asked, and committed only after Clerk agreed,
    so a refusal on either side changes nothing."""
    user = _lock_other(db, admin, user_id)
    if user.student_id == student_id:
        db.rollback()
        return user
    user.student_id = student_id
    user.student_id_verified_at = user.student_id_verified_by_user_id = None
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise conflict(TAKEN_MESSAGE) from None
    username = f"s{student_id}" if student_id else f"freed{secrets.token_hex(8)}"
    try:
        clerk_users.set_username(user.clerk_user_id, username)
    except clerk_users.ClerkUsernameTaken:
        db.rollback()
        raise conflict("Another sign-in account already uses this student ID in Clerk. Free it there first.") from None
    except clerk_users.ClerkUnavailable as exc:
        db.rollback()
        logger.error("Student ID change refused by Clerk: %s", exc)
        raise api_error(503, "The sign-in service could not be updated, so nothing was changed. Try again shortly.") from None
    db.commit()
    audit.record("student_id_changed" if student_id else "student_id_freed", admin.id, "user", user.id)
    return user


def verified_at_handover(db: Session, admin_id: uuid.UUID, claimant_id: uuid.UUID, student_id: str | None) -> None:
    """Staff just confirmed the physical card against `student_id`. Call after the handover is committed: this is a
    convenience and must never make a recorded handover look failed. Skipped if the number changed meanwhile."""
    if not student_id:
        return
    try:
        result = db.execute(
            update(User)
            .where(User.id == claimant_id, User.student_id == student_id, User.student_id_verified_at.is_(None), User.deleted_at.is_(None))
            .values(student_id_verified_at=utcnow(), student_id_verified_by_user_id=admin_id)
            .execution_options(synchronize_session=False)
        )
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Could not mark the student ID of %s as verified after a handover", claimant_id)
        return
    if result.rowcount:
        audit.record("student_id_verified", admin_id, "user", claimant_id, via="handover")
