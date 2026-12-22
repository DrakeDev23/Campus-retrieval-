import uuid
from datetime import date

from pydantic import field_validator, model_validator

from app.models.enums import ReportStatus, ReportType, ReviewDecision
from app.schemas.common import Category, CleanText, ORMModel, RequestModel, UtcDatetime, latest_allowed_date
from app.schemas.user import UserSummary
from app.schemas.photo import PhotoResponse


class ReportResponse(ORMModel):
    """Student view: no reviewer identity or internal review note."""

    id: uuid.UUID
    user_id: uuid.UUID
    item_id: uuid.UUID | None
    report_type: ReportType
    report_status: ReportStatus
    title: str
    description: str
    location: str
    reported_date: date
    category: str | None
    created_at: UtcDatetime
    reviewed_at: UtcDatetime | None
    photos: list[PhotoResponse] = []


class ReportAdminResponse(ReportResponse):
    reviewed_by_user_id: uuid.UUID | None
    review_note: str | None
    reporter: UserSummary | None = None


class ReportFields(RequestModel):
    """Validated multipart fields of POST /reports (api-design.md §7.3)."""

    report_type: ReportType
    title: CleanText(1, 255)
    description: CleanText(1, 5000)
    location: CleanText(1, 500)
    reported_date: date
    category: Category | None = None

    @field_validator("reported_date")
    @classmethod
    def _date_not_in_future(cls, value: date) -> date:
        if value > latest_allowed_date():
            raise ValueError("reported_date cannot be in the future")
        return value


class ReportUpdate(RequestModel):
    title: CleanText(1, 255) | None = None
    description: CleanText(1, 5000) | None = None
    location: CleanText(1, 500) | None = None
    reported_date: date | None = None
    category: Category | None = None

    @field_validator("reported_date")
    @classmethod
    def _date_not_in_future(cls, value: date | None) -> date | None:
        if value is not None and value > latest_allowed_date():
            raise ValueError("reported_date cannot be in the future")
        return value

    @model_validator(mode="after")
    def _check(self):
        if not self.model_fields_set:
            raise ValueError("at least one field is required")
        for name in ("title", "description", "location", "reported_date"):
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} cannot be null")
        return self


class ReportReview(RequestModel):
    decision: ReviewDecision
    review_note: CleanText(1, 2000) | None = None
    category: Category | None = None
