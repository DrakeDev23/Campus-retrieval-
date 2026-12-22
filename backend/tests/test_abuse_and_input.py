"""Hostile input, search leaks, per-account limits, duplicate submissions and blocking work. Every test here
reproduces something the 2026-12 audit found (docs/security-design.md)."""

import threading
import time

import anyio
import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app
from app.services import storage
from tests.conftest import create_item, png_bytes, submit_claim, submit_report

API = "/api/v1"
LOST = {"title": "Umbrella", "category": "other", "description": "Black", "last_known_location": "Gym", "date_lost": "2026-01-10"}


@pytest.fixture
def lenient(client):
    """Returns 500 responses instead of raising, to check what a real client would get."""
    return TestClient(client.app, raise_server_exceptions=False)


# ---- input ----------------------------------------------------------------------------------------


@pytest.mark.parametrize("path", ["/items?keyword=%00a", "/items?category=%00", "/items?location=a%00", "/lost-items?keyword=%00a", "/lost-items?category=%00a"])
def test_nul_in_a_search_is_not_an_error(lenient, h, path):
    assert lenient.get(f"{API}{path}", headers=h["alice"]).status_code == 200


@pytest.mark.parametrize("path", ["/items", "/lost-items", "/users/me/reports", "/users/me/claims"])
def test_page_number_has_an_upper_bound(lenient, h, path):
    assert lenient.get(f"{API}{path}?page=99999999999999999999", headers=h["alice"]).status_code == 422


def test_characters_the_database_cannot_store_are_removed(lenient, h, monkeypatch):
    from app.services import clerk_users

    invited = []
    monkeypatch.setattr(clerk_users, "create_invitation", lambda email, _url: invited.append(email) or clerk_users.ClerkInvitation("inv_test", True))
    headers = {**h["alice"], "Content-Type": "application/json"}
    r = lenient.patch(f"{API}/users/me", content=b'{"first_name": "\\ud800Ali\\u0000ce"}', headers=headers)
    assert r.status_code == 200 and r.json()["first_name"] == "Alice"
    r = lenient.post(f"{API}/admin/administrators", json={"first_name": "A", "last_name": "B", "email": "a\x00b@x.edu"}, headers=h["admin"])
    assert r.status_code == 201 and invited == ["ab@x.edu"]


def test_json_bodies_have_a_small_limit_and_uploads_keep_theirs(client, h):
    headers = {**h["alice"], "Content-Type": "application/json"}
    r = client.patch(f"{API}/users/me", content=b'{"first_name": "' + b"a" * 200_000 + b'"}', headers=headers)
    assert r.status_code == 413
    padded = png_bytes() + b"\0" * 200_000
    assert submit_report(client, h["alice"], photo=("a.png", padded, "image/png")).status_code == 201


# ---- search cannot recover masked details ------------------------------------------------------------


@pytest.mark.parametrize("probe", ["0917", "09171234567", "finder", "finder@mail.com"])
def test_student_search_does_not_match_hidden_contact_details(client, h, probe):
    create_item(client, h["admin"], description="Call 09171234567 or finder@mail.com", location_found_or_lost="Desk, ask 09171234567")
    client.post(f"{API}/lost-items", data={**LOST, "description": "Call 09171234567 or finder@mail.com"}, headers=h["alice"])
    for query in ("keyword", "location"):
        assert client.get(f"{API}/items", params={query: probe}, headers=h["alice"]).json()["total"] == 0
    assert client.get(f"{API}/lost-items", params={"keyword": probe}, headers=h["bob"]).json()["total"] == 0
    # staff, and the person who wrote it, still find it
    assert client.get(f"{API}/items", params={"keyword": probe}, headers=h["admin"]).json()["total"] == 1
    assert client.get(f"{API}/lost-items", params={"keyword": probe}, headers=h["admin"]).json()["total"] == 1


def test_student_search_still_matches_visible_text_and_follows_edits(client, h):
    item = create_item(client, h["admin"], description="Call 09171234567, cracked case")
    search = lambda word: client.get(f"{API}/items", params={"keyword": word}, headers=h["alice"]).json()["total"]  # noqa: E731
    assert search("CRACKED") == search("smartphone") == search("engineering") == 1
    client.patch(f"{API}/items/{item['id']}", json={"description": "Leather sleeve"}, headers=h["admin"])
    assert search("cracked") == 0 and search("leather") == 1
    client.patch(f"{API}/items/{item['id']}", json={"category": "ids_wallets"}, headers=h["admin"])
    assert search("leather") == 0


# ---- rate limits ------------------------------------------------------------------------------------


def test_one_account_is_limited_without_affecting_others_on_the_same_address(client, h, monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_USER_PER_MINUTE", 3)
    codes = [client.get(f"{API}/users/me", headers=h["alice"]).status_code for _ in range(5)]
    assert codes == [200, 200, 200, 429, 429]
    assert client.get(f"{API}/users/me", headers=h["bob"]).status_code == 200


def test_forwarding_headers_do_not_give_a_new_allowance(client, h, monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_USER_PER_MINUTE", 2)
    monkeypatch.setattr(settings, "RATE_LIMIT_IP_PER_MINUTE", 4)
    spoof = lambda n: {"X-Forwarded-For": f"10.0.0.{n}", "X-Real-IP": f"10.0.0.{n}", "Forwarded": f"for=10.0.0.{n}"}  # noqa: E731
    assert [client.get(f"{API}/users/me", headers={**h["alice"], **spoof(n)}).status_code for n in range(4)] == [200, 200, 429, 429]
    assert client.get(f"{API}/users/me", headers={**h["bob"], **spoof(9)}).status_code == 429  # the address ceiling


def test_rejected_tokens_are_limited_but_valid_ones_from_the_same_address_are_not(client, h, monkeypatch):
    from app.core.clerk_auth import get_clerk_user_id

    monkeypatch.setattr(settings, "RATE_LIMIT_AUTH_FAILURES_PER_MINUTE", 3)
    fake = app.dependency_overrides.pop(get_clerk_user_id)
    codes = [client.get(f"{API}/users/me", headers={"Authorization": "Bearer garbage"}).status_code for _ in range(5)]
    assert codes == [401, 401, 401, 429, 429]
    app.dependency_overrides[get_clerk_user_id] = fake
    assert client.get(f"{API}/users/me", headers=h["alice"]).status_code == 200


def test_repeated_first_sign_ins_stop_calling_clerk(client, monkeypatch):
    from app.services import clerk_users

    calls = []

    def unavailable(clerk_user_id):
        calls.append(clerk_user_id)
        raise clerk_users.ClerkUnavailable("timeout")

    monkeypatch.setattr(clerk_users, "fetch_clerk_profile", unavailable)
    monkeypatch.setattr(settings, "RATE_LIMIT_PROVISION_PER_MINUTE", 2)
    codes = [client.get(f"{API}/auth/me", headers={"Authorization": "Bearer test:user_new"}).status_code for _ in range(4)]
    assert codes == [503, 503, 429, 429] and len(calls) == 2


def test_every_write_has_its_own_limit():
    """A new write endpoint without a limit fails here."""
    def flat(dependant):
        for sub in dependant.dependencies:
            yield sub.call
            yield from flat(sub)

    def routes(router):
        for route in router.routes:
            if hasattr(route, "dependant"):
                yield route
            for name in ("routes", "original_router", "router"):
                nested = getattr(route, name, None)
                if nested is not None and hasattr(nested, "routes"):
                    yield from routes(nested)

    seen = 0
    for route in routes(app):
        if not route.methods - {"GET", "HEAD"}:
            continue
        seen += 1
        limits = [c for c in flat(route.dependant) if getattr(c, "__qualname__", "").startswith("user_rate_limit.")]
        assert limits, f"{route.methods} {route.path} has no rate limit"
    assert seen >= 25


# ---- duplicate submissions -----------------------------------------------------------------------------


def test_same_report_again_is_a_409_that_names_the_first(client, h, monkeypatch):
    first = submit_report(client, h["alice"]).json()
    again = submit_report(client, h["alice"])
    assert again.status_code == 409
    details = again.json()["error"]["details"]
    assert details["reason"] == "duplicate_submission" and details["resource_id"] == first["id"]
    assert submit_report(client, h["alice"], description="A second, green bottle").status_code == 201
    assert submit_report(client, h["bob"]).status_code == 201  # someone else's identical report is not a duplicate
    client.patch(f"{API}/reports/{first['id']}/cancel", headers=h["alice"])
    assert submit_report(client, h["alice"]).status_code == 201  # cancelled by mistake: may be sent again
    monkeypatch.setattr(settings, "DUPLICATE_SUBMISSION_WINDOW_SECONDS", 0)
    assert submit_report(client, h["alice"]).status_code == 201


def test_refused_duplicate_does_not_upload_its_photo(client, h, supabase):
    photo = ("a.png", png_bytes(), "image/png")
    assert client.post(f"{API}/lost-items", data=LOST, files={"photo": photo}, headers=h["alice"]).status_code == 201
    assert client.post(f"{API}/lost-items", data=LOST, files={"photo": photo}, headers=h["alice"]).status_code == 409
    assert len(supabase.objects) == 1


# ---- blocking work and storage ---------------------------------------------------------------------------


@pytest.mark.parametrize("target", ["reports", "lost-items"])
def test_slow_storage_does_not_stop_other_requests(client, h, monkeypatch, target):
    release = threading.Event()
    monkeypatch.setattr(storage, "put_object", lambda *_a: release.wait(5))
    data = LOST if target == "lost-items" else {"report_type": "found", "title": "x", "description": "d", "location": "l", "reported_date": "2026-01-10"}

    async def main():
        finished = {}
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:

            async def upload():
                await c.post(f"{API}/{target}", data=data, files={"photo": ("a.png", png_bytes(), "image/png")}, headers=h["alice"])
                finished["upload"] = time.monotonic()

            async def ping():
                await anyio.sleep(0.3)
                assert (await c.get("/health")).status_code == 200
                finished["ping"] = time.monotonic()
                release.set()

            async with anyio.create_task_group() as group:
                group.start_soon(upload)
                group.start_soon(ping)
        assert finished["ping"] < finished["upload"]

    started = time.monotonic()
    anyio.run(main)
    assert time.monotonic() - started < 4  # with a blocked event loop the ping only runs after the 5 s wait


def test_signed_urls_are_reused_until_half_their_life(client, h, supabase, monkeypatch):
    item = create_item(client, h["admin"])
    client.post(f"{API}/items/{item['id']}/photos", files={"file": ("p.png", png_bytes(), "image/png")}, headers=h["admin"])
    url = lambda: client.get(f"{API}/items", headers=h["alice"]).json()["items"][0]["primary_photo"]["presigned_url"]  # noqa: E731
    first = url()
    supabase.sign_requests.clear()
    assert url() == first and supabase.sign_requests == []
    now = time.monotonic()
    monkeypatch.setattr(storage.time, "monotonic", lambda: now + settings.PRESIGNED_URL_TTL_SECONDS / 2 + 1)
    url()
    assert len(supabase.sign_requests) == 1


def test_only_the_expected_image_decoders_run():
    """A file whose first bytes say PNG is never handed to another of Pillow's decoders."""
    with pytest.raises(Exception) as caught:  # noqa: PT011
        storage._reencode(b"\x89PNG\r\n\x1a\n" + b"not a png", "image/png")
    assert caught.value.status_code in (415, 422, 400)


def test_message_threads_are_read_in_windows(client, h):
    item = create_item(client, h["admin"])
    claim = submit_claim(client, h["alice"], item["id"]).json()
    url = f"{API}/claims/{claim['id']}/messages"
    for n in range(5):
        assert client.post(url, json={"content": f"m{n}"}, headers=h["alice"]).status_code == 201
    texts = lambda rows: [m["content"] for m in rows]  # noqa: E731
    newest = client.get(f"{url}?limit=2", headers=h["admin"]).json()
    assert texts(newest) == ["m3", "m4"]
    older = client.get(f"{url}?limit=2&before={newest[0]['id']}", headers=h["admin"]).json()
    assert texts(older) == ["m1", "m2"]
    assert texts(client.get(url, headers=h["admin"]).json()) == ["m0", "m1", "m2", "m3", "m4"]
    # an id from a different thread says nothing about it
    other = submit_claim(client, h["bob"], item["id"]).json()
    assert client.get(f"{API}/claims/{other['id']}/messages?before={newest[0]['id']}", headers=h["bob"]).status_code == 404
