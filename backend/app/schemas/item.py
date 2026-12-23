import uuid
from datetime import date
from typing import Annotated, Literal

from pydantic import AfterValidator, model_validator

from app.models.enums import ItemStatus
from app.schemas.common import Category, CleanText, ORMModel, RequestModel, UtcDatetime, latest_allowed_date
from app.schemas.photo import PrimaryPhoto


class ItemSummary(ORMModel):
    """List row (api-design.md §8.4) plus the primary photo URL (implementation-plan.md Phase 8)."""

    id: uuid.UUID
    title: str
    category: str
    item_status: ItemStatus
    location_found_or_lost: str | None
    description: str | None
    found_date: date | None
    created_at: UtcDatetime
    updated_at: UtcDatetime
    primary_photo: PrimaryPhoto | None = None
    is_sensitive: bool = False
    """True for ID, wallet and document items. Students get no photos and masked text for these."""
    is_own_report: bool = False
    """Students only: true when the viewer is the student who reported this found item. They cannot claim it."""


class ItemAdminSummary(ItemSummary):
    pending_claim_count: int = 0


class ItemDetail(ItemSummary):
    lost_date: date | None
    resolved_at: UtcDatetime | None


class ItemAdminDetail(ItemDetail):
    reported_by_user_id: uuid.UUID
    resolved_by_user_id: uuid.UUID | None
    pending_claim_count: int = 0


def _not_future(value: date | None) -> date | None:
    if value is not None and value > latest_allowed_date():
        raise ValueError("cannot be in the future")
    return value


PastDate = Annotated[date, AfterValidator(_not_future)]


class ItemCreate(RequestModel):
    """api-design.md §7.3b. Created items start as `active`."""

    title: CleanText(1, 255)
    category: Category
    description: CleanText(1, 5000) | None = None
    location_found_or_lost: CleanText(1, 500)
    found_date: PastDate | None = None


class ItemUpdate(RequestModel):
    title: CleanText(1, 255) | None = None
    category: Category | None = None
    description: CleanText(1, 5000) | None = None
    location_found_or_lost: CleanText(1, 500) | None = None
    found_date: PastDate | None = None
    lost_date: PastDate | None = None

    @model_validator(mode="after")
    def _not_empty(self):
        if not self.model_fields_set:
            raise ValueError("at least one field is required")
        for name in ("title", "category", "location_found_or_lost"):
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} cannot be null")
        return self


class ItemStatusUpdate(RequestModel):
    item_status: ItemStatus
    note: CleanText(1, 2000) | None = None
    # Manual handover (claimed -> resolved) only: the administrator confirms the student's physical ID was checked.
    id_verified: bool = False


ItemSort = Literal["-updated_at", "updated_at", "-created_at", "created_at", "title"]
