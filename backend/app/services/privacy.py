"""Single place for the student-facing privacy rules (PM spec DEV-104, security-design.md §6.4).

Every response or message that shows item text to someone other than an administrator goes
through `public_text` / `public_item_text`: catalog rows, item detail, claim responses, QR
cards and emails. Administrators see the stored text.

Rules:
- Sensitive items (IDs, wallets, documents; `Item.is_sensitive`): numbers of 6 or more digits
  (student IDs have 6 to 10) are replaced with "[hidden]" in title, description and location.
- All items: e-mail addresses and phone-number-like digit groups are replaced too, so finders
  cannot publish contact details or identity numbers by accident.
- Search follows the same rules: students match `search_text`, which is built from the masked text
  (core/masking.py), so a query can never find something the response hides.
"""

from app.core.masking import HIDDEN, mask_contact_details, mask_identity_numbers, public_text
from app.models.item import Item, is_sensitive_category
from app.models.item_report import ItemReport
from app.models.user import User
from app.services.common import is_admin

__all__ = [
    "HIDDEN", "display_title", "mask_contact_details", "mask_identity_numbers", "public_item_text", "public_text", "report_display_title",
]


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
