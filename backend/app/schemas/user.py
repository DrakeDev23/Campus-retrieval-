import uuid

from pydantic import model_validator

from app.schemas.common import CleanText, ORMModel, RequestModel, UtcDatetime


class UserSummary(ORMModel):
    """Identity of a reporter or claimant, shown to administrators only."""

    id: uuid.UUID
    email: str
    first_name: str | None
    last_name: str | None
    student_id: str | None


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
