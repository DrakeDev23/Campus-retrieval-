import re
import uuid
from typing import Annotated

from pydantic import AfterValidator, model_validator

from app.schemas.common import CleanText, ORMModel, RequestModel, UtcDatetime


class UserSummary(ORMModel):
    """Identity of a reporter or claimant, shown to administrators only."""

    id: uuid.UUID
    email: str
    first_name: str | None
    last_name: str | None
    student_id: str | None
    student_id_verified_at: UtcDatetime | None = None


class UserProfileResponse(ORMModel):
    """api-design.md §8.1 plus first_name and last_name. Returned by /auth/me and /users/me."""

    id: str
    clerk_user_id: str
    email: str
    first_name: str | None
    last_name: str | None
    role: str
    is_active: bool
    created_at: UtcDatetime
    updated_at: UtcDatetime

    @classmethod
    def from_user(cls, user) -> "UserProfileResponse":
        """Shared by GET /auth/me and /users/me so both return the same fields."""
        return cls.model_validate({**{f: getattr(user, f) for f in cls.model_fields}, "id": str(user.id)})


class UserAdminResponse(UserProfileResponse):
    """An account in the staff directory. The student ID is never part of a student's own profile response."""

    student_id: str | None
    student_id_verified_at: UtcDatetime | None


def _student_id(value: str) -> str:
    value = value.strip()
    if not re.fullmatch(r"[0-9]{6,10}", value):
        raise ValueError("must be 6 to 10 digits")
    return value


class StudentIdUpdate(RequestModel):
    student_id: Annotated[str, AfterValidator(_student_id)] | None  # required; null frees the number


class StudentIdVerification(RequestModel):
    verified: bool


class UserProfileUpdate(RequestModel):
    """PATCH /users/me. Only display names are editable; email, role, student ID and status
    are never accepted from the client (security-design.md §6.1, §7.5)."""

    first_name: CleanText(1, 255) | None = None
    last_name: CleanText(1, 255) | None = None

    @model_validator(mode="after")
    def _not_empty(self):
        if not self.model_fields_set:
            raise ValueError("at least one field is required")
        return self


class UserStatusUpdate(RequestModel):
    is_active: bool
