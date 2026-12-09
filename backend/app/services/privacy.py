"""Single place for the student-facing privacy rules (PM spec DEV-104, security-design.md §6.4).

Every response or message that shows item text to someone other than an administrator goes
through `public_text` / `public_item_text`: catalog rows, item detail, claim responses, QR
cards and emails. Administrators see the stored text.

Rules:
- Sensitive items (IDs, wallets, documents; `Item.is_sensitive`): 9 to 10 digit numbers are
  replaced with "[hidden]" in title, description and location.
- All items: e-mail addresses and phone-number-like digit groups are replaced too, so finders
  cannot publish contact details or identity numbers by accident.
"""

import re

from app.models.item import Item, is_sensitive_category
from app.models.item_report import ItemReport
from app.models.user import User
from app.services.common import is_admin

HIDDEN = "[hidden]"

_LONG_NUMBER = re.compile(r"\b\d{9,10}\b")
_EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+")
# Digit groups joined by spaces, dots, dashes or brackets that add up to 9+ digits (phone
# numbers). ISO dates (2026-01-10) have only 8 digits and stay readable.
_PHONE = re.compile(r"(?<![\w])\+?\(?\d[\d\s().-]{7,}\d(?![\w])")


def _digit_count(value: str) -> int:
    return sum(c.isdigit() for c in value)


def _mask_phone(match: re.Match) -> str:
    return HIDDEN if _digit_count(match.group(0)) >= 9 else match.group(0)


def mask_contact_details(text: str | None) -> str | None:
    if not text:
        return text
    return _PHONE.sub(_mask_phone, _EMAIL.sub(HIDDEN, text))


def mask_identity_numbers(text: str | None) -> str | None:
    return _LONG_NUMBER.sub(HIDDEN, text) if text else text


def public_text(text: str | None, *, sensitive: bool) -> str | None:
    """Text as a student may see it."""
    text = mask_contact_details(text)
    return mask_identity_numbers(text) if sensitive else text


def public_item_text(item: Item) -> dict[str, str | None]:
    """Masked title, description and location of an item, for every non-administrator."""
    return {
        "title": public_text(item.title, sensitive=item.is_sensitive),
        "description": public_text(item.description, sensitive=item.is_sensitive),
        "location_found_or_lost": public_text(item.location_found_or_lost, sensitive=item.is_sensitive),
    }


def display_title(item: Item, viewer: User | None = None) -> str:
    """Item title for a viewer. `viewer=None` means "a student or an e-mail recipient": masked."""
    if viewer is not None and is_admin(viewer):
        return item.title
    return public_text(item.title, sensitive=item.is_sensitive) or ""


def report_display_title(report: ItemReport) -> str:
    """Report title for e-mails: reports of sensitive categories get the same masking as items."""
    return public_text(report.title, sensitive=is_sensitive_category(report.category)) or ""
