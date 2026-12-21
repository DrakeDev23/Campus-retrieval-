import uuid
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import api_error
from app.models.enums import Role
from app.models.user import User
from app.schemas.user import UserSummary

FORBIDDEN_MESSAGE = "You do not have permission to access this {resource}."


def is_admin(user: User) -> bool:
    return user.role == Role.ADMINISTRATOR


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


def user_summary(user: User | None) -> UserSummary | None:
    return UserSummary.model_validate(user) if user else None


def escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


_LOCK_NOT_AVAILABLE = "55P03"


def lock_row(db: Session, stmt):
    """Run a `SELECT ... FOR UPDATE` statement with a bounded wait (PM spec DEV-105).

    On PostgreSQL the wait is capped by LOCK_TIMEOUT_SECONDS. If another administrator holds the
    lock for longer, the transaction is rolled back and the caller gets 409 asking to refresh
    instead of hanging until the proxy times out. Other databases (SQLite in unit tests) have
    no row locks and run the statement as is."""
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text(f"SET LOCAL lock_timeout = {max(1, int(settings.LOCK_TIMEOUT_SECONDS * 1000))}"))
    try:
        return db.scalar(stmt)
    except OperationalError as exc:
        if getattr(exc.orig, "sqlstate", None) != _LOCK_NOT_AVAILABLE:
            raise
        db.rollback()
        raise conflict("Another administrator is working on this item right now. Refresh the page and try again.") from None
