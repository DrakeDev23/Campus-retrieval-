import re
import uuid
from typing import Literal

from pydantic import AfterValidator
from typing import Annotated

from app.schemas.common import CleanText, ORMModel, RequestModel, UtcDatetime, clean_text

_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _email(value: str) -> str:
    value = clean_text(value).lower()
    if len(value) > 320 or not _EMAIL.match(value):
        raise ValueError("enter a valid email address")
    return value


Email = Annotated[str, AfterValidator(_email)]


class AdministratorResponse(ORMModel):
    id: uuid.UUID
    email: str
    first_name: str | None
    last_name: str | None
    is_active: bool
    created_at: UtcDatetime


class InvitationResponse(ORMModel):
    """An address that becomes administrator on first sign-in (no account exists yet)."""

    id: uuid.UUID
    email: str
    first_name: str | None
    last_name: str | None
    created_at: UtcDatetime
    expires_at: UtcDatetime


class AdministratorList(ORMModel):
    administrators: list[AdministratorResponse]
    invitations: list[InvitationResponse]


class AdministratorInvite(RequestModel):
    first_name: CleanText(1, 100)
    last_name: CleanText(1, 100)
    email: Email


class InviteResult(ORMModel):
    outcome: Literal["invited", "promoted"]
    email_sent: bool = False
    """True when Clerk e-mailed an invitation link. False when the person already has an account
    (promoted) or already exists in Clerk: they only need to sign in at /admin/login."""
    administrator: AdministratorResponse | None = None
    invitation: InvitationResponse | None = None


class AdministratorAction(RequestModel):
    action: Literal["deactivate", "reactivate", "demote"]
