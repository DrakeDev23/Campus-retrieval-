import uuid
from dataclasses import dataclass

from fastapi import Query


DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 50
MAX_PAGE = 10_000  # also keeps the OFFSET inside what the database accepts
MESSAGE_WINDOW = 100


@dataclass(frozen=True)
class PageParams:
    page: int
    page_size: int


def page_params(
    page: int = Query(1, ge=1, le=MAX_PAGE),
    page_size: int = Query(DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE),
) -> PageParams:
    return PageParams(page, page_size)


@dataclass(frozen=True)
class MessageWindow:
    """The newest `limit` messages, or the newest `limit` that are older than message `before`."""

    limit: int = MESSAGE_WINDOW
    before: uuid.UUID | None = None


def message_window(limit: int = Query(MESSAGE_WINDOW, ge=1, le=MESSAGE_WINDOW), before: uuid.UUID | None = Query(None)) -> MessageWindow:
    return MessageWindow(limit, before)
