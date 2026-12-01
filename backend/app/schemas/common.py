import re
import uuid
from datetime import datetime, timezone
from typing import Annotated, Generic, TypeVar

from pydantic import AfterValidator, BaseModel, ConfigDict

T = TypeVar("T")

_CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _clean_text(value: str) -> str:
    return _CONTROL_CHARS.sub("", value).strip()


UtcDatetime = Annotated[datetime, AfterValidator(_aware)]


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
    return Annotated[str, AfterValidator(_clean_text), AfterValidator(_check_after_clean(min_length, max_length))]


def _category(value: str) -> str:
    return _check_after_clean(1, 100)(_clean_text(value).lower())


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
