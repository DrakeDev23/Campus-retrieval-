"""Regression tests from the OWASP review: log forging, unexpected provider answers, injection strings."""

import base64
import io
import json
import logging

import httpx
import jwt
import pytest

from app.core import clerk_auth, logging_config
from app.core.config import settings
from app.main import app
from app.services import clerk_users, storage
from fastapi.testclient import TestClient
from tests.conftest import create_item

API = "/api/v1"
FORGED = "2026-01-01 00:00:00,000 INFO app.audit audit action=admin_promoted actor=attacker"


@pytest.fixture
def log_output(monkeypatch):
    """What the handler the application itself installs writes."""
    logger = logging.getLogger("app")
    monkeypatch.setattr(logger, "handlers", [])
    logging_config.configure_logging()
    buffer = io.StringIO()
    logger.handlers[0].setStream(buffer)
    return buffer


def test_a_token_cannot_forge_a_log_line(monkeypatch, log_output):
    client = jwt.PyJWKClient("https://clerk.invalid/jwks")
    key = {"kty": "RSA", "kid": "real", "use": "sig", "n": "sXch" + "A" * 338, "e": "AQAB"}
    monkeypatch.setattr(client, "fetch_data", lambda: {"keys": [key]})
    monkeypatch.setattr(clerk_auth, "_get_jwks_client", lambda: client)
    monkeypatch.setattr(settings, "CLERK_JWKS_URL", "https://clerk.invalid/jwks")

    def part(value):
        return base64.urlsafe_b64encode(json.dumps(value).encode()).decode().rstrip("=")

    token = f"{part({'alg': 'RS256', 'kid': f'x{chr(10)}{FORGED}'})}.{part({'sub': 'x'})}.c2ln"
    assert TestClient(app).get(f"{API}/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401
    output = log_output.getvalue()
    assert "admin_promoted" in output  # still recorded, as part of the rejected-token line
    assert not any(line.startswith(FORGED) for line in output.splitlines())


def test_a_url_cannot_send_terminal_escapes_to_the_log(log_output):
    TestClient(app).get(f"{API}/x%1b[31mred")
    assert "\x1b" not in log_output.getvalue() and "\\x1b[31mred" in log_output.getvalue()


def test_tracebacks_keep_their_line_breaks(log_output):
    try:
        raise RuntimeError("boom")
    except RuntimeError:
        logging.getLogger("app.x").exception("failed")
    assert "failed\nTraceback (most recent call last):\n" in log_output.getvalue()


@pytest.mark.parametrize("body", [b"<html>502</html>", b"[]", b"null"])
def test_an_unexpected_clerk_answer_is_reported_as_unavailable(monkeypatch, body):
    monkeypatch.setattr(settings, "CLERK_SECRET_KEY", "sk_test_dummy_for_tests")
    monkeypatch.setattr(clerk_users.httpx, "get", lambda *a, **k: httpx.Response(200, content=body))
    with pytest.raises(clerk_users.ClerkUnavailable):
        clerk_users.fetch_clerk_profile("user_x")
    for status in (200, 422):
        monkeypatch.setattr(clerk_users.httpx, "post", lambda *a, status=status, **k: httpx.Response(status, content=body))
        with pytest.raises(clerk_users.ClerkUnavailable):
            clerk_users.create_invitation("a@campus.test", "")


@pytest.mark.parametrize("emails", [None, [None], "x", [{"id": "e1", "email_address": 5, "verification": {"status": "verified"}}]])
def test_a_clerk_profile_without_a_usable_email_is_never_accepted(monkeypatch, emails):
    monkeypatch.setattr(settings, "CLERK_SECRET_KEY", "sk_test_dummy_for_tests")
    payload = {"primary_email_address_id": "e1", "email_addresses": emails}
    monkeypatch.setattr(clerk_users.httpx, "get", lambda *a, **k: httpx.Response(200, json=payload))
    with pytest.raises(clerk_users.ClerkUserHasNoVerifiedEmail):
        clerk_users.fetch_clerk_profile("user_x")


def test_an_unexpected_storage_answer_is_reported_as_unavailable(supabase, monkeypatch):
    transport = httpx.MockTransport(lambda _request: httpx.Response(200, content=b"null"))
    monkeypatch.setattr(storage, "_transport", transport)
    storage.reset_client()
    with pytest.raises(storage.StorageUnavailable):
        storage.presigned_get_urls(["items/a/b.png"])


@pytest.mark.parametrize("text", ["' OR '1'='1", "'; DROP TABLE items; --", "%", "_", "\\"])
@pytest.mark.parametrize("field", ["keyword", "location"])
def test_search_text_is_data_never_sql(client, h, field, text):
    create_item(client, h["admin"])
    response = client.get(f"{API}/items", params={field: text}, headers=h["alice"])
    assert response.status_code == 200 and response.json()["total"] == 0
    assert client.get(f"{API}/items", headers=h["alice"]).json()["total"] == 1
