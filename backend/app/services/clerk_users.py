"""Read a user's profile from the Clerk Backend API (server-side, uses CLERK_SECRET_KEY).

Needed because Clerk's default session token carries only the user ID (`sub`), not the
email or name. Called once per user, when the local record is first created.
"""

import logging
import re
from dataclasses import dataclass

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

_PREFIXED_STUDENT_ID = re.compile(r"^s(\d{6,10})$")


class ClerkUnavailable(Exception):
    """Clerk could not be asked (not configured, network error, or unexpected response)."""


class ClerkUserHasNoVerifiedEmail(Exception):
    pass


class ClerkUsernameTaken(Exception):
    pass


@dataclass(frozen=True)
class ClerkProfile:
    clerk_user_id: str
    email: str
    first_name: str | None
    last_name: str | None
    student_id: str | None


def _json_object(response: httpx.Response) -> dict:
    """The body as a JSON object, or ClerkUnavailable: a proxy error page must not become an unhandled exception."""
    try:
        body = response.json()
    except ValueError as exc:
        raise ClerkUnavailable("Clerk API returned a body that is not JSON") from exc
    if not isinstance(body, dict):
        raise ClerkUnavailable("Clerk API returned an unexpected body")
    return body


def _objects(value) -> list[dict]:
    return [entry for entry in value if isinstance(entry, dict)] if isinstance(value, list) else []


def student_id_from_username(username: str | None) -> str | None:
    match = _PREFIXED_STUDENT_ID.match(username or "")
    return match.group(1) if match else None


def fetch_clerk_profile(clerk_user_id: str) -> ClerkProfile:
    if not settings.CLERK_SECRET_KEY:
        raise ClerkUnavailable("CLERK_SECRET_KEY is not set")
    url = f"{settings.CLERK_API_URL.rstrip('/')}/users/{clerk_user_id}"
    try:
        response = httpx.get(url, headers={"Authorization": f"Bearer {settings.CLERK_SECRET_KEY}"}, timeout=5)
    except httpx.HTTPError as exc:
        raise ClerkUnavailable(f"request failed: {type(exc).__name__}") from exc
    if response.status_code != 200:
        raise ClerkUnavailable(f"Clerk API returned {response.status_code}")

    data = _json_object(response)
    primary_id = data.get("primary_email_address_id")
    email = next(
        (
            e.get("email_address")
            for e in _objects(data.get("email_addresses"))
            if e.get("id") == primary_id and (e.get("verification") or {}).get("status") == "verified"
        ),
        None,
    )
    if not email or not isinstance(email, str):
        raise ClerkUserHasNoVerifiedEmail(clerk_user_id)

    return ClerkProfile(
        clerk_user_id=clerk_user_id,
        email=email.strip().lower(),
        first_name=data.get("first_name") or None,
        last_name=data.get("last_name") or None,
        student_id=student_id_from_username(data.get("username")),
    )


def set_username(clerk_user_id: str, username: str) -> None:
    """Change the Clerk username (students sign in with `s<student ID>`). Raises ClerkUsernameTaken or ClerkUnavailable."""
    if not settings.CLERK_SECRET_KEY:
        raise ClerkUnavailable("CLERK_SECRET_KEY is not set")
    url = f"{settings.CLERK_API_URL.rstrip('/')}/users/{clerk_user_id}"
    try:
        response = httpx.patch(url, json={"username": username}, headers={"Authorization": f"Bearer {settings.CLERK_SECRET_KEY}"}, timeout=5)
    except httpx.HTTPError as exc:
        raise ClerkUnavailable(f"request failed: {type(exc).__name__}") from exc
    if response.status_code == 200:
        return
    # Clerk documents more than one code for a name in use, so match the body and not one exact status.
    if response.status_code in (400, 409, 422) and any(code in response.text for code in ("form_identifier_exists", "username_exists")):
        raise ClerkUsernameTaken
    raise ClerkUnavailable(f"Clerk API returned {response.status_code}")


def delete_clerk_user(clerk_user_id: str) -> bool:
    """Delete the identity in Clerk (Backend API). Never raises: returns whether Clerk no longer
    has the user (a 404 counts as deleted). Used after the local account is anonymised."""
    if not settings.CLERK_SECRET_KEY:
        logger.warning("Clerk identity not deleted: CLERK_SECRET_KEY is not set")
        return False
    url = f"{settings.CLERK_API_URL.rstrip('/')}/users/{clerk_user_id}"
    try:
        response = httpx.delete(url, headers={"Authorization": f"Bearer {settings.CLERK_SECRET_KEY}"}, timeout=5)
    except httpx.HTTPError as exc:
        logger.error("Clerk identity deletion failed: %s", type(exc).__name__)
        return False
    if response.status_code in (200, 204, 404):
        return True
    logger.error("Clerk identity deletion failed: Clerk API returned %s", response.status_code)
    return False



@dataclass(frozen=True)
class ClerkInvitation:
    """`clerk_invitation_id` is None when Clerk already has a user with that address: nothing was
    e-mailed and the person simply signs in."""

    clerk_invitation_id: str | None
    email_sent: bool


def create_invitation(email: str, redirect_url: str) -> ClerkInvitation:
    """Ask Clerk to e-mail a sign-up link for `email` (Backend API `POST /invitations`). The link
    carries a `__clerk_ticket` that the invite page turns into an account with a verified address.
    Raises ClerkUnavailable if Clerk cannot be reached or refuses (plan, key or rate limit)."""
    if not settings.CLERK_SECRET_KEY:
        raise ClerkUnavailable("CLERK_SECRET_KEY is not set")
    url = f"{settings.CLERK_API_URL.rstrip('/')}/invitations"
    body = {"email_address": email, "notify": True, "ignore_existing": False}
    if redirect_url:
        body["redirect_url"] = redirect_url
    try:
        response = httpx.post(url, json=body, headers={"Authorization": f"Bearer {settings.CLERK_SECRET_KEY}"}, timeout=10)
    except httpx.HTTPError as exc:
        raise ClerkUnavailable(f"request failed: {type(exc).__name__}") from exc
    if response.status_code == 200:
        return ClerkInvitation(str(_json_object(response).get("id") or "") or None, True)
    codes = {e.get("code") for e in _objects(_json_object(response).get("errors"))} if response.status_code == 422 else set()
    if codes & {"duplicate_record", "form_identifier_exists", "invitation_already_exists"}:
        return ClerkInvitation(None, False)
    raise ClerkUnavailable(f"Clerk API returned {response.status_code}")


def revoke_invitation(clerk_invitation_id: str) -> bool:
    """Best effort: returns whether Clerk confirmed the revocation. Never raises."""
    if not settings.CLERK_SECRET_KEY or not clerk_invitation_id:
        return False
    url = f"{settings.CLERK_API_URL.rstrip('/')}/invitations/{clerk_invitation_id}/revoke"
    try:
        response = httpx.post(url, headers={"Authorization": f"Bearer {settings.CLERK_SECRET_KEY}"}, timeout=10)
    except httpx.HTTPError as exc:
        logger.error("Clerk invitation revoke failed: %s", type(exc).__name__)
        return False
    return response.status_code in (200, 204, 404)
