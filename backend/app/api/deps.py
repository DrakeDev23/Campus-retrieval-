"""Authentication and RBAC dependencies (implementation-plan.md Phase 4, security-design.md §7.1-7.2).

The role is always read from the local `users` row resolved from the verified Clerk token,
never from the token or the request.
"""

from fastapi import Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.v1.endpoints.auth import resolve_current_user
from app.core.clerk_auth import get_clerk_user_id, get_optional_clerk_user_id
from app.core.database import get_db
from app.models.enums import Role
from app.models.user import User

_FORBIDDEN = "You do not have permission to perform this action."


def get_current_user(
    clerk_user_id: str = Depends(get_clerk_user_id),
    db: Session = Depends(get_db),
) -> User:
    return resolve_current_user(db, clerk_user_id)


def get_optional_current_user(
    clerk_user_id: str | None = Depends(get_optional_clerk_user_id),
    db: Session = Depends(get_db),
) -> User | None:
    """Anonymous visitors (no token) get None. A supplied token is verified and provisioned the same way."""
    if clerk_user_id is None:
        return None
    return resolve_current_user(db, clerk_user_id)


def require_role(*roles: Role):
    allowed = {str(r) for r in roles}

    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed:
            raise HTTPException(status.HTTP_403_FORBIDDEN, _FORBIDDEN)
        return user

    return dependency


require_admin = require_role(Role.ADMINISTRATOR)
require_student = require_role(Role.STUDENT)
