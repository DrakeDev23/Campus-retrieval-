"""Status vocabularies (database-design.md §9.2, api-design.md §15)."""

from enum import StrEnum


class Role(StrEnum):
    STUDENT = "student"
    ADMINISTRATOR = "administrator"


class ReportType(StrEnum):
    FOUND = "found"
    MISSING = "missing"


class ReportStatus(StrEnum):
    PENDING_REVIEW = "pending_review"
    APPROVED = "approved"
    REJECTED = "rejected"
    CANCELLED = "cancelled"


class LostItemStatus(StrEnum):
    OPEN = "open"
    POTENTIAL_MATCH = "potential_match"
    RECOVERED = "recovered"
    CLOSED = "closed"


class ItemStatus(StrEnum):
    ACTIVE = "active"
    CLAIMED = "claimed"
    RESOLVED = "resolved"
    ARCHIVED = "archived"


class ClaimStatus(StrEnum):
    PENDING_REVIEW = "pending_review"
    APPROVED = "approved"
    REJECTED = "rejected"
    CLOSED = "closed"
    WITHDRAWN = "withdrawn"


class ReviewDecision(StrEnum):
    APPROVED = "approved"
    REJECTED = "rejected"


class PinAttemptOutcome(StrEnum):
    SUCCESS = "success"
    INVALID_PIN = "invalid_pin"
    LOCKED = "locked"
    EXPIRED = "expired"
    ALREADY_REDEEMED = "already_redeemed"
    NOT_ISSUED = "not_issued"
    NOT_ELIGIBLE = "not_eligible"


ALLOWED_IMAGE_MIME_TYPES = ("image/jpeg", "image/png", "image/webp")
MAX_PHOTO_BYTES = 5 * 1024 * 1024


def sql_in(values) -> str:
    """Render a CHECK constraint value list: ('a', 'b')."""
    return "(" + ", ".join(f"'{v}'" for v in values) + ")"
