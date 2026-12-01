import uuid
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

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
