import re
from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Generic, TypeVar

from pydantic import AfterValidator, BaseModel, ConfigDict

T = TypeVar("T")

# Control characters, and lone surrogates (JSON "\\ud800"): PostgreSQL can store neither.
_CONTROL_CHARS = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]")


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def clean_text(value: str) -> str:
    return _CONTROL_CHARS.sub("", value).strip()


def clean_query(value: str | None) -> str | None:
    """A free-text query parameter with characters PostgreSQL rejects removed; blank becomes None."""
    return clean_text(value) or None if value else None


UtcDatetime = Annotated[datetime, AfterValidator(_aware)]


def latest_allowed_date() -> date:
    """Latest calendar date accepted for date-only report fields.

    The API runs in UTC while students enter dates in their local timezone. A student ahead of
    UTC can legitimately submit their local "today" while it is still "tomorrow" in UTC, so allow
    one day of timezone slack. The frontend still prevents dates after the student's local today.
    """
    return datetime.now(timezone.utc).date() + timedelta(days=1)


def _check_after_clean(min_length: int, max_length: int):
    def check(value: str) -> str:
        if len(value) < min_length:
            raise ValueError(f"must be at least {min_length} characters")
        if len(value) > max_length:
            raise ValueError(f"must be at most {max_length} characters")
        return value

    return check


def CleanText(min_length: int = 1, max_length: int = 2000):
    """String that is cleaned first and then length-checked, so '   ' is rejected."""
    return Annotated[str, AfterValidator(clean_text), AfterValidator(_check_after_clean(min_length, max_length))]


def _category(value: str) -> str:
    return _check_after_clean(1, 100)(clean_text(value).lower())


Category = Annotated[str, AfterValidator(_category)]


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class RequestModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Page(BaseModel, Generic[T]):
    items: list[T]
    page: int
    page_size: int
    total: int
