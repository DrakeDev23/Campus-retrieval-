import uuid
from datetime import date

from pydantic import field_validator, model_validator

from app.models.enums import LostItemStatus
from app.schemas.common import Category, CleanText, ORMModel, RequestModel, UtcDatetime, latest_allowed_date
from app.schemas.user import UserSummary


class LostItemPhoto(ORMModel):
    """The optional photo. `presigned_url` is a short-lived signed URL into the private bucket; the storage key
    never leaves the server."""

    presigned_url: str
    mime_type: str


class LostItemPublic(ORMModel):
    """What any signed-in student may see. No reporter identity, no identifying details, no staff notes."""

    id: uuid.UUID
    title: str
    category: str
    description: str
    last_known_location: str
    date_lost: date
    status: LostItemStatus
    created_at: UtcDatetime
    updated_at: UtcDatetime
    is_mine: bool = False
    photo: LostItemPhoto | None = None


class LostItemOwnerResponse(LostItemPublic):
    """The reporting student's own view: adds the private identifying details."""

    identifying_details: str | None = None
    status_changed_at: UtcDatetime | None = None


class MatchedItemSummary(ORMModel):
    id: uuid.UUID
    title: str
    item_status: str


class LostItemAdminResponse(LostItemOwnerResponse):
    reporter: UserSummary | None = None
    reporter_id: uuid.UUID
    matched_item: MatchedItemSummary | None = None
    status_note: str | None = None
    status_changed_by_user_id: uuid.UUID | None = None
    recovered_at: UtcDatetime | None = None
    closed_at: UtcDatetime | None = None


def _not_future(value: date | None) -> date | None:
    if value is not None and value > latest_allowed_date():
        raise ValueError("date_lost cannot be in the future")
    return value


class LostItemFields(RequestModel):
    """Validated multipart fields of POST /lost-items."""

    title: CleanText(1, 255)
    category: Category
    description: CleanText(1, 5000)
    last_known_location: CleanText(1, 500)
    date_lost: date
    identifying_details: CleanText(1, 2000) | None = None

    @field_validator("date_lost")
    @classmethod
    def _date(cls, value: date) -> date:
        return _not_future(value)

    @field_validator("identifying_details", mode="before")
    @classmethod
    def _blank_details(cls, value):
        return None if isinstance(value, str) and not value.strip() else value


class LostItemUpdate(RequestModel):
    title: CleanText(1, 255) | None = None
    category: Category | None = None
    description: CleanText(1, 5000) | None = None
    last_known_location: CleanText(1, 500) | None = None
    date_lost: date | None = None
    identifying_details: CleanText(1, 2000) | None = None  # null clears it

    @field_validator("date_lost")
    @classmethod
    def _date(cls, value: date | None) -> date | None:
        return _not_future(value)

    @field_validator("identifying_details", mode="before")
    @classmethod
    def _blank_details(cls, value):
        return None if isinstance(value, str) and not value.strip() else value

    @model_validator(mode="after")
    def _check(self):
        if not self.model_fields_set:
            raise ValueError("at least one field is required")
        for name in ("title", "category", "description", "last_known_location", "date_lost"):
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} cannot be null")
        return self


class LostItemStatusUpdate(RequestModel):
    """Administrator status change. `matched_item_id` is required for potential_match and a `note` (the ownership
    verification) is required for recovered."""

    status: LostItemStatus
    matched_item_id: uuid.UUID | None = None
    note: CleanText(1, 2000) | None = None


class LostItemMessageResponse(ORMModel):
    id: uuid.UUID
    lost_item_id: uuid.UUID
    sender_user_id: uuid.UUID
    sender_role: str
    content: str
    kind: str = "text"
    created_at: UtcDatetime
