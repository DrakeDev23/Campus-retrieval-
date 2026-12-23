import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import and_, or_, select, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.api.pagination import MessageWindow
from app.core.config import settings
from app.core.errors import api_error
from app.models.enums import Role
from app.models.user import User
from app.schemas.user import UserSummary

FORBIDDEN_MESSAGE = "You do not have permission to access this {resource}."


def is_admin(user: User | None) -> bool:
    return user is not None and user.role == Role.ADMINISTRATOR


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def not_found(resource: str, resource_id) -> HTTPException:
    return api_error(
        status.HTTP_404_NOT_FOUND,
        f"{resource.replace('_', ' ').capitalize()} not found.",
        resource=resource,
        resource_id=str(resource_id),
    )


def forbidden(resource: str, resource_id) -> HTTPException:
    return api_error(
        status.HTTP_403_FORBIDDEN,
        FORBIDDEN_MESSAGE.format(resource=resource.replace("_", " ")),
        resource=resource,
        resource_id=str(resource_id),
    )


def conflict(message: str) -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, message)


def unprocessable(message: str) -> HTTPException:
    return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, message)


def users_by_id(db: Session, ids) -> dict[uuid.UUID, User]:
    ids = {i for i in ids if i}
    if not ids:
        return {}
    return {u.id: u for u in db.scalars(select(User).where(User.id.in_(ids)))}


def refuse_duplicate(db: Session, model, *open_and_own, fields: dict) -> None:
    """409 if this person already has an identical open record from the last few minutes. That is a double click, or a
    retry after the first response got lost, not a second report. `details` points at the existing record."""
    since = utcnow() - timedelta(seconds=settings.DUPLICATE_SUBMISSION_WINDOW_SECONDS)
    same = [getattr(model, name).is_not_distinct_from(value) for name, value in fields.items()]
    existing = db.scalar(select(model.id).where(*open_and_own, *same, model.created_at > since, model.deleted_at.is_(None)).limit(1))
    if existing is not None:
        raise api_error(
            status.HTTP_409_CONFLICT,
            "You already submitted this report a moment ago. If this is a different item, change the description to tell them apart.",
            reason="duplicate_submission",
            resource_id=str(existing),
        )


def user_summary(user: User | None) -> UserSummary | None:
    return UserSummary.model_validate(user) if user else None


def escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


_LOCK_NOT_AVAILABLE = "55P03"


def limit_lock_wait(db: Session) -> None:
    """Cap every later lock wait of this transaction at LOCK_TIMEOUT_SECONDS (PostgreSQL only)."""
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text(f"SET LOCAL lock_timeout = {max(1, int(settings.LOCK_TIMEOUT_SECONDS * 1000))}"))


def lock_account(db: Session, user_id: uuid.UUID) -> User:
    """Lock one account row and return it freshly read; 403 if it was deactivated or deleted meanwhile.

    Everything a person submits (claims, reports) and everything that closes their account takes this lock first,
    before any item, claim or report row. So their own requests run one after another: per-person limits and the
    duplicate check cannot be passed by sending requests in parallel, and nothing is created for an account that is
    being closed. FOR NO KEY UPDATE, because plain FOR UPDATE would also block rows that merely reference the user."""
    user = lock_row(db, select(User).where(User.id == user_id).with_for_update(key_share=True).execution_options(populate_existing=True))
    if user is None or not user.is_active or user.deleted_at is not None:
        db.rollback()
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account is deactivated.")
    return user


def lock_row(db: Session, stmt):
    """Run a `SELECT ... FOR UPDATE` statement with a bounded wait (PM spec DEV-105).

    On PostgreSQL the wait is capped by LOCK_TIMEOUT_SECONDS. If another transaction holds the
    lock for longer, the transaction is rolled back and the caller gets 409 asking to refresh
    instead of hanging until the proxy times out. Other databases (SQLite in unit tests) have
    no row locks and run the statement as is."""
    limit_lock_wait(db)
    try:
        return db.scalar(stmt)
    except OperationalError as exc:
        if getattr(exc.orig, "sqlstate", None) != _LOCK_NOT_AVAILABLE:
            raise
        db.rollback()
        raise conflict("Someone else is working on this right now. Refresh the page and try again.") from None


def message_window(db: Session, model, thread, window: MessageWindow) -> list:
    """One screenful of a message thread, oldest first. `thread` is the condition that selects the thread; `before`
    is looked up inside that thread only, so an id from somebody else's thread is a 404 like any unknown one."""
    stmt = select(model).where(thread)
    if window.before is not None:
        anchor = db.scalar(select(model).where(thread, model.id == window.before))
        if anchor is None:
            raise not_found("message", window.before)
        stmt = stmt.where(or_(model.created_at < anchor.created_at, and_(model.created_at == anchor.created_at, model.id < anchor.id)))
    return list(db.scalars(stmt.order_by(model.created_at.desc(), model.id.desc()).limit(window.limit)))[::-1]
