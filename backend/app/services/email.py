"""Transactional email through Resend, run as FastAPI BackgroundTasks (implementation-plan.md
Phase 11, security-design.md §11).

Rules:
- Called after the business change is committed; a delivery failure is logged and never
  changes the API response or the database.
- Bodies are plain text with the minimum needed to identify the event. Internal staff notes,
  claim messages and other students' details are never included.
"""

import logging
import time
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


def deliver(email: Email) -> bool:
    """Send with a bounded number of attempts. Never raises: a provider outage must not turn a
    committed business action into an error. Returns whether the message was accepted.
    Recipient addresses are not logged on failure."""
    if email.to.endswith(".invalid"):
        return False
    if not settings.RESEND_API_KEY:
        logger.info("Email not sent (RESEND_API_KEY unset): %r", email.subject)
        return False
    attempts = max(1, settings.EMAIL_MAX_ATTEMPTS)
    for attempt in range(1, attempts + 1):
        try:
            resend.api_key = settings.RESEND_API_KEY
            resend.Emails.send({"from": settings.EMAIL_FROM, "to": [email.to], "subject": email.subject, "text": email.text})
            return True
        except Exception as exc:
            logger.warning("Email delivery failed (%s) attempt %d/%d for %r", type(exc).__name__, attempt, attempts, email.subject)
            if attempt < attempts:
                time.sleep(settings.EMAIL_RETRY_DELAY_SECONDS * attempt)
    logger.error("Email gave up after %d attempts: %r", attempts, email.subject)
    return False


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


def claim_message_received(to: str, item_title: str) -> Email:
    return Email(to, "New message about your claim", f"Staff sent you a message about your claim for \"{_title(item_title)}\". Sign in to read and reply.{_FOOTER}")


def handover_qr_sent(to: str, item_title: str) -> Email:
    return Email(to, "Your pickup QR code is ready", f"Staff sent you the pickup QR code for \"{_title(item_title)}\" in your claim messages. Sign in to open it, then show it at the lost-and-found desk with your student ID.{_FOOTER}")


def handover_confirmed(to: str, item_title: str) -> Email:
    return Email(to, "Item handover recorded", f"Staff recorded that \"{_title(item_title)}\" was handed over to you. If this is not correct, contact the campus lost-and-found office.{_FOOTER}")


def approval_revoked(to: str, item_title: str) -> Email:
    return Email(to, "Your claim approval was withdrawn", f"The approval of your claim for \"{_title(item_title)}\" was withdrawn by staff. Contact the campus lost-and-found office if you have questions.{_FOOTER}")


def lost_item_potential_match(to: str, title: str) -> Email:
    return Email(to, "A possible match for your lost item", f"Staff found a possible match for your lost-item report \"{_title(title)}\". Nothing is decided yet: staff will contact you through the portal to verify that it is yours.{_FOOTER}")


def lost_item_recovered(to: str, title: str) -> Email:
    return Email(to, "Your lost item was marked as recovered", f"Staff marked your lost-item report \"{_title(title)}\" as recovered. If this is not correct, contact the campus lost-and-found office.{_FOOTER}")


def lost_item_message_received(to: str, title: str) -> Email:
    return Email(to, "New message about your lost item", f"Staff sent you a message about your lost-item report \"{_title(title)}\". Sign in to read and reply.{_FOOTER}")
