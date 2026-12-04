"""Clerk identity deletion used by DELETE /users/me. The real function is imported at module
load, before conftest's autouse fixture replaces it, so no request ever leaves the machine."""

import httpx
import pytest

from app.core.config import settings
from app.services.clerk_users import delete_clerk_user as real_delete_clerk_user


@pytest.mark.parametrize("status_code,expected", [(200, True), (204, True), (404, True), (401, False), (403, False), (500, False)])
def test_result_follows_clerk_status(monkeypatch, status_code, expected):
    calls = []
    monkeypatch.setattr(settings, "CLERK_SECRET_KEY", "sk_test_secret")
    monkeypatch.setattr(httpx, "delete", lambda url, **kw: calls.append((url, kw["headers"])) or httpx.Response(status_code))
    assert real_delete_clerk_user("user_123") is expected
    url, headers = calls[0]
    assert url.endswith("/users/user_123") and headers == {"Authorization": "Bearer sk_test_secret"}


def test_network_error_returns_false(monkeypatch):
    def boom(url, **kw):
        raise httpx.ConnectError("down")

    monkeypatch.setattr(settings, "CLERK_SECRET_KEY", "sk_test_secret")
    monkeypatch.setattr(httpx, "delete", boom)
    assert real_delete_clerk_user("user_123") is False


def test_missing_secret_key_makes_no_request(monkeypatch):
    monkeypatch.setattr(settings, "CLERK_SECRET_KEY", "")
    monkeypatch.setattr(httpx, "delete", lambda *a, **k: pytest.fail("must not call Clerk without a key"))
    assert real_delete_clerk_user("user_123") is False
