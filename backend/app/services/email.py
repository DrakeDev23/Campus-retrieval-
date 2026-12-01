"""Transactional email through Resend, run as FastAPI BackgroundTasks (implementation-plan.md
Phase 11, security-design.md §11).

Rules:
- Called after the business change is committed; a delivery failure is logged and never
  changes the API response or the database.
- Bodies are plain text with the minimum needed to identify the event. Internal staff notes,
  claim messages and other students' details are never included.
"""

import logging
from dataclasses import dataclass

import resend

from app.core.config import settings

logger = logging.getLogger(__name__)

_MAX_TITLE = 80
_FOOTER = "\n\nSign in to the Campus Lost & Found portal for details.\nThis is an automated message; replies are not monitored."


@dataclass(frozen=True)
class Email:
    to: str
    subject: str
    text: str


def _title(value: str) -> str:
    value = " ".join(value.split())
    return value if len(value) <= _MAX_TITLE else value[: _MAX_TITLE - 1] + "…"


def deliver(email: Email) -> None:
    if not settings.RESEND_API_KEY:
        logger.info("Email not sent (RESEND_API_KEY unset): %r to %s", email.subject, email.to)
        return
    try:
        resend.api_key = settings.RESEND_API_KEY
        resend.Emails.send({"from": settings.EMAIL_FROM, "to": [email.to], "subject": email.subject, "text": email.text})
    except Exception as exc:
        logger.warning("Email delivery failed (%s) for %r", type(exc).__name__, email.subject)


def report_submitted(to: str, report_title: str, report_type: str) -> Email:
    kind = "found-item" if report_type == "found" else "missing-item"
    return Email(to, "We received your report", f"Your {kind} report \"{_title(report_title)}\" was submitted and is waiting for staff review.{_FOOTER}")


def found_report_approved(to: str, item_title: str) -> Email:
    return Email(to, "Your found-item report was approved", f"Thank you. \"{_title(item_title)}\" is now listed in the campus catalog so its owner can claim it.{_FOOTER}")


def report_reviewed(to: str, report_title: str, approved: bool) -> Email:
    outcome = "approved" if approved else "not approved"
    return Email(to, f"Your report was {outcome}", f"Staff reviewed your report \"{_title(report_title)}\". It was {outcome}.{_FOOTER}")


def claim_submitted(to: str, item_title: str) -> Email:
    return Email(to, "We received your claim", f"Your claim for \"{_title(item_title)}\" was submitted. Staff will review it and may message you through the portal.{_FOOTER}")


def claim_approved(to: str, item_title: str) -> Email:
    return Email(
        to,
        "Your claim was approved: ready for pickup",
        f"Your claim for \"{_title(item_title)}\" was approved. Bring your student ID to the campus lost-and-found desk. "
        f"Your pickup card is in the portal; it is a reference only and staff will check your ID.{_FOOTER}",
    )


def claim_rejected(to: str, item_title: str) -> Email:
    return Email(to, "Update on your claim", f"Your claim for \"{_title(item_title)}\" was not approved.{_FOOTER}")
