"""Supabase Storage integration: upload, signed retrieval and deletion over real HTTP calls to an in-memory
Supabase (tests/fake_supabase.py), and the end-to-end bucket check used before a release."""

import logging

import httpx
import pytest

from app import maintenance
from app.core.config import settings
from app.services import storage
from tests.conftest import create_item, png_bytes, submit_report
from tests.fake_supabase import FakeSupabase

API = "/api/v1"


def image():
    return storage.ValidatedImage(png_bytes(), "image/png", "png", None)


# ---- upload ------------------------------------------------------------------------------------

def test_upload_sends_the_service_role_key_and_stores_the_bytes(supabase):
    storage.put_object("items/abc/one.png", image())
    assert supabase.objects["items/abc/one.png"].data == png_bytes()
    assert ("POST", f"/storage/v1/object/{supabase.bucket}/items/abc/one.png") in supabase.requests


def test_upload_never_overwrites_an_existing_object(supabase):
    storage.put_object("items/abc/one.png", image())
    with pytest.raises(storage.StorageUnavailable):
        storage.put_object("items/abc/one.png", storage.ValidatedImage(b"other", "image/png", "png", None))
    assert supabase.objects["items/abc/one.png"].data == png_bytes()


def test_a_wrong_key_is_refused_by_storage_and_surfaces_as_503(client, h, supabase, monkeypatch, Session):
    monkeypatch.setattr(settings, "SUPABASE_SERVICE_ROLE_KEY", "sb_secret_wrong_key_000000000000")
    storage.reset_client()
    r = submit_report(client, h["alice"], photo=("a.png", png_bytes(), "image/png"))
    assert r.status_code == 503 and supabase.objects == {}
    assert client.get(f"{API}/users/me/reports", headers=h["alice"]).json()["total"] == 0


def test_storage_outage_during_upload_is_503_and_leaves_nothing(client, h, supabase):
    supabase.fail_next.append(("POST", 500))
    assert submit_report(client, h["alice"], photo=("a.png", png_bytes(), "image/png")).status_code == 503
    assert supabase.objects == {}


def test_object_keys_are_server_generated_and_url_safe(client, h, supabase):
    photo = submit_report(client, h["alice"], photo=("../../etc/pass wd.png", png_bytes(), "image/png")).json()["photos"][0]
    assert photo["s3_object_key"].startswith("reports/") and " " not in photo["s3_object_key"] and ".." not in photo["s3_object_key"]


# ---- retrieval ---------------------------------------------------------------------------------

def test_signed_urls_for_many_photos_use_one_request(client, h, supabase):
    item = create_item(client, h["admin"])
    for _ in range(3):
        client.post(f"{API}/items/{item['id']}/photos", files={"file": ("p.png", png_bytes(), "image/png")}, headers=h["admin"])
    storage.signed_urls.clear()
    supabase.sign_requests.clear()
    photos = client.get(f"{API}/items/{item['id']}/photos", headers=h["admin"]).json()
    assert len(photos) == 3 and len(supabase.sign_requests) == 1 and len(supabase.sign_requests[0]["paths"]) == 3


def test_search_signs_all_primary_photos_in_one_request(client, h, supabase):
    for index in range(3):
        item = create_item(client, h["admin"], title=f"Item {index}")
        client.post(f"{API}/items/{item['id']}/photos", files={"file": ("p.png", png_bytes(), "image/png")}, headers=h["admin"])
    storage.signed_urls.clear()
    supabase.sign_requests.clear()
    listed = client.get(f"{API}/items", headers=h["alice"]).json()["items"]
    assert len(listed) == 3 and all(i["primary_photo"]["presigned_url"] for i in listed) and len(supabase.sign_requests) == 1


def test_catalog_still_loads_when_photo_signing_is_down(client, h, supabase):
    item = create_item(client, h["admin"])
    client.post(f"{API}/items/{item['id']}/photos", files={"file": ("p.png", png_bytes(), "image/png")}, headers=h["admin"])
    storage.signed_urls.clear()
    supabase.fail_next.append(("POST", 500))
    r = client.get(f"{API}/items", headers=h["alice"])
    assert r.status_code == 200 and r.json()["items"][0]["primary_photo"] is None


def test_photo_endpoints_answer_503_when_signing_is_down(client, h, supabase):
    item = create_item(client, h["admin"])
    client.post(f"{API}/items/{item['id']}/photos", files={"file": ("p.png", png_bytes(), "image/png")}, headers=h["admin"])
    storage.signed_urls.clear()
    supabase.fail_next.append(("POST", 500))
    assert client.get(f"{API}/items/{item['id']}/photos", headers=h["admin"]).status_code == 503


def test_unsignable_key_is_left_out_of_a_batch(supabase):
    storage.put_object("items/abc/one.png", image())
    urls = storage.presigned_get_urls(["items/abc/one.png", "items/abc/missing.png"])
    assert list(urls) == ["items/abc/one.png"] and urls["items/abc/one.png"].startswith("https://testproject.supabase.co/storage/v1/object/sign/")


def test_signed_url_downloads_the_object_and_expires(supabase):
    storage.put_object("items/abc/one.png", image())
    url = storage.presigned_get_url("items/abc/one.png")
    with httpx.Client(transport=supabase.transport) as browser:
        assert browser.get(url).content == png_bytes()
        supabase.advance(settings.PRESIGNED_URL_TTL_SECONDS + 1)
        assert browser.get(url).status_code == 400


def test_signing_a_missing_object_fails_cleanly(supabase):
    with pytest.raises(storage.StorageUnavailable):
        storage.presigned_get_url("items/abc/missing.png")


# ---- deletion ----------------------------------------------------------------------------------

def test_delete_removes_the_object_and_is_idempotent(supabase):
    storage.put_object("items/abc/one.png", image())
    storage.delete_object_strict("items/abc/one.png")
    assert supabase.objects == {}
    storage.delete_object_strict("items/abc/one.png")  # already gone: fine


def test_strict_delete_raises_but_best_effort_delete_does_not(supabase, caplog):
    storage.put_object("items/abc/one.png", image())
    supabase.fail_next.append(("DELETE", 500))
    with pytest.raises(storage.StorageUnavailable):
        storage.delete_object_strict("items/abc/one.png")
    supabase.fail_next.append(("DELETE", 500))
    with caplog.at_level(logging.ERROR):
        storage.delete_object("items/abc/one.png")
    assert "Orphaned storage object" in caplog.text


def test_failed_purge_delete_keeps_the_photo_row(client, h, supabase, Session):
    from datetime import timedelta

    from sqlalchemy import select

    from app.models.item import Item
    from app.models.item_photo import ItemPhoto
    from app.services.common import utcnow

    item = create_item(client, h["admin"])
    client.post(f"{API}/items/{item['id']}/photos", files={"file": ("p.png", png_bytes(), "image/png")}, headers=h["admin"])
    client.patch(f"{API}/items/{item['id']}/status", json={"item_status": "archived"}, headers=h["admin"])
    with Session() as db:
        import uuid

        db.get(Item, uuid.UUID(item["id"])).resolved_at = utcnow() - timedelta(days=settings.PHOTO_RETENTION_DAYS + 1)
        db.commit()
        supabase.fail_next.append(("DELETE", 500))
        assert maintenance.purge_photos(db, execute=True) == 0
        assert db.scalar(select(ItemPhoto)) is not None and len(supabase.objects) == 1
        assert maintenance.purge_photos(db, execute=True) == 1  # next run succeeds
    assert supabase.objects == {}


# ---- secrets -----------------------------------------------------------------------------------

def test_the_key_is_never_logged(client, h, supabase, caplog):
    caplog.set_level(logging.DEBUG)
    supabase.fail_next.append(("POST", 500))
    submit_report(client, h["alice"], photo=("a.png", png_bytes(), "image/png"))
    storage.delete_object("reports/none/none.png")
    assert supabase.service_key not in caplog.text


def test_the_key_stays_out_of_settings_exposed_to_the_frontend():
    import pathlib

    root = pathlib.Path(__file__).resolve().parents[2] / "frontend"
    if not root.is_dir():  # the backend image contains only backend files
        pytest.skip("frontend sources are not present (backend-only checkout or image)")
    for env_file in (root / ".env.example", root / "Dockerfile"):
        assert "SUPABASE_SERVICE_ROLE" not in env_file.read_text()
    assert "SERVICE_ROLE" in (root / "vite.config.js").read_text()  # the build refuses a VITE_* variable with that name


# ---- release check: private bucket, end to end ---------------------------------------------------

def test_check_storage_passes_for_a_private_bucket(supabase):
    results = maintenance.check_storage()
    assert [name for name, ok, _ in results if not ok] == []
    assert {name for name, _, _ in results} >= {"bucket is private", "upload with service role key", "signed URL returns the uploaded bytes",
                                                  "object URL without a signature is refused", "public URL is refused", "deleted object is no longer served"}
    assert supabase.objects == {}  # the temporary object is gone


def test_check_storage_fails_for_a_public_bucket(supabase):
    supabase.public = True
    results = maintenance.check_storage()
    assert ("bucket is private", False, "public=True") in results
    assert supabase.objects == {}


def test_check_storage_detects_a_bad_key_and_still_cleans_up(supabase, monkeypatch):
    monkeypatch.setattr(settings, "SUPABASE_SERVICE_ROLE_KEY", "sb_secret_wrong_key_000000000000")
    storage.reset_client()
    results = maintenance.check_storage()
    assert any(not ok for _, ok, _ in results)


def test_check_storage_command_exit_codes(supabase, capsys):
    assert maintenance.main(["check-storage"]) == 0
    out = capsys.readouterr().out
    assert "PASS  bucket is private" in out and supabase.service_key not in out
    supabase.public = True
    assert maintenance.main(["check-storage"]) == 1
    assert "FAIL  bucket is private" in capsys.readouterr().out


def test_fake_supabase_requires_the_service_key():
    fake = FakeSupabase()
    bad = httpx.Client(transport=fake.transport, base_url="https://x.supabase.co/storage/v1", headers={"apikey": "nope"})
    assert bad.post(f"/object/{fake.bucket}/a.png", content=b"x").status_code == 401
    assert fake.objects == {}


@pytest.mark.parametrize(
    "url,key,expected",
    [
        ("", "sb_secret_" + "k" * 30, "SUPABASE_URL"),
        ("https://abcdefgh.supabase.co", "", "SUPABASE_SERVICE_ROLE_KEY"),
        ("https://abcdefgh.supabase.co", "sb_publishable_" + "p" * 30, "publishable"),
    ],
)
def test_check_storage_explains_a_missing_or_wrong_configuration_without_calling_supabase(monkeypatch, capsys, url, key, expected):
    monkeypatch.setattr(settings, "SUPABASE_URL", url)
    monkeypatch.setattr(settings, "SUPABASE_SERVICE_ROLE_KEY", key)
    storage.reset_client()
    results = maintenance.check_storage()
    assert len(results) == 1 and results[0][0] == "configuration" and not results[0][1] and expected in results[0][2]
    assert maintenance.main(["check-storage"]) == 1
    assert key == "" or key not in capsys.readouterr().out  # the key is never printed


# ---- check-storage always tests Supabase; upload cache header ---------------------------------------------

def test_check_storage_tests_supabase_even_in_local_mode_and_writes_nothing_locally(supabase, monkeypatch, tmp_path):
    local_dir = tmp_path / "local-storage"
    monkeypatch.setattr(settings, "STORAGE_BACKEND", "local")
    monkeypatch.setattr(settings, "LOCAL_STORAGE_DIR", str(local_dir))
    results = maintenance.check_storage()
    assert [name for name, ok, _ in results if not ok] == []
    uploads = [path for method, path in supabase.requests if method == "POST" and path.startswith(f"/storage/v1/object/{supabase.bucket}/healthcheck/")]
    assert len(uploads) == 1  # the test object went to Supabase ...
    assert supabase.objects == {}  # ... and was removed again
    assert not local_dir.exists()  # nothing was written to local storage


def test_check_storage_cleans_up_in_supabase_when_a_later_check_fails(supabase, monkeypatch, tmp_path):
    local_dir = tmp_path / "local-storage"
    monkeypatch.setattr(settings, "STORAGE_BACKEND", "local")
    monkeypatch.setattr(settings, "LOCAL_STORAGE_DIR", str(local_dir))

    def broken_signing(key):
        raise storage.StorageUnavailable("sign failed")

    monkeypatch.setattr(storage, "supabase_presigned_get_url", broken_signing)
    results = maintenance.check_storage()
    assert ("storage reachable", False, "StorageUnavailable") in results
    assert supabase.objects == {}  # removed from Supabase by the cleanup, not left behind
    assert not local_dir.exists()


def test_uploads_are_cached_privately_for_less_than_a_signed_url_lives(supabase):
    storage.put_object("items/x/a.png", storage.ValidatedImage(png_bytes(), "image/png", "png", None))
    assert supabase.objects["items/x/a.png"].cache_control == "private, max-age=300"
    assert 300 < settings.PRESIGNED_URL_TTL_SECONDS


# ---- deletion is proven with a fresh signed URL; no signed URLs in logs ------------------------------------

def test_a_stale_cdn_copy_of_the_old_signed_url_does_not_fail_the_deletion_check(supabase):
    supabase.stale_cdn = True  # like the real Supabase CDN: the URL signed before the delete keeps answering 200
    results = maintenance.check_storage()
    assert [name for name, ok, _ in results if not ok] == []
    deletion = next(r for r in results if r[0] == "deleted object is no longer served")
    assert deletion[1] is True and deletion[2] == "fresh signed URL refused: HTTP 400"
    assert supabase.objects == {}


def test_the_deletion_check_fails_when_the_object_survives_and_cleanup_retries(supabase, monkeypatch, caplog):
    calls = []

    def delete_that_does_nothing(key):
        calls.append(key)  # Supabase answered OK but the object is still there

    monkeypatch.setattr(storage, "supabase_delete_object_strict", delete_that_does_nothing)
    results = maintenance.check_storage()
    deletion = next(r for r in results if r[0] == "deleted object is no longer served")
    assert deletion[1] is False and "still exists" in deletion[2]
    assert len(calls) == 2  # the check's delete, then the cleanup's retry because deletion was not confirmed


def test_cleanup_logs_the_key_but_never_a_url_when_it_cannot_delete(supabase, monkeypatch, caplog):
    import logging

    caplog.set_level(logging.ERROR, logger="app.maintenance")

    def failing_delete(key):
        raise storage.StorageUnavailable("delete failed")

    monkeypatch.setattr(storage, "supabase_delete_object_strict", failing_delete)
    results = maintenance.check_storage()
    assert ("storage reachable", False, "StorageUnavailable") in results
    errors = [r.getMessage() for r in caplog.records if r.name == "app.maintenance"]
    assert len(errors) == 1 and "healthcheck/" in errors[0] and "token" not in errors[0] and "http" not in errors[0]


def _every_log_line(caplog):
    return [r.getMessage() for r in caplog.records]


def test_check_storage_logs_no_signed_urls_or_tokens(supabase, caplog):
    import logging

    caplog.set_level(logging.DEBUG)  # even if someone turns logging all the way up
    logging.getLogger("httpx").setLevel(logging.NOTSET)
    results = maintenance.check_storage()
    assert [name for name, ok, _ in results if not ok] == []
    lines = _every_log_line(caplog)
    tokens = list(supabase.tokens)
    assert tokens, "the check signed at least one URL"
    for line in lines:
        assert "token=" not in line and "eyJ" not in line, line
        assert not any(t in line for t in tokens), line
    assert all("?" not in d for _, _, d in results)  # the printed details never contain a URL


def test_httpx_request_lines_keep_method_path_and_status_but_lose_the_query(caplog):
    import logging

    from app.core.logging_config import quiet_http_client_logs

    caplog.set_level(logging.DEBUG)
    quiet_http_client_logs()
    httpx_logger = logging.getLogger("httpx")
    httpx_logger.setLevel(logging.DEBUG)  # simulate someone enabling request logs
    jwt = "eyJhbGciOiJFUzI1NiJ9.eyJ1cmwiOiJidWNrZXQva2V5LnBuZyJ9.c2lnbmF0dXJlc2lnbmF0dXJl"
    httpx_logger.info('HTTP Request: %s %s "%s %d %s"', "GET", f"https://p.supabase.co/storage/v1/object/sign/b/k.png?token={jwt}", "HTTP/1.1", 200, "OK")
    line = [r.getMessage() for r in caplog.records if r.name == "httpx"][-1]
    assert line == 'HTTP Request: GET https://p.supabase.co/storage/v1/object/sign/b/k.png?<redacted> "HTTP/1.1 200 OK"'


def test_the_maintenance_command_quiets_http_request_logs(supabase, caplog, monkeypatch):
    """Starts from an httpx logger with no level and no filter (as in a fresh process), so the test measures what
    the command itself does, not settings left behind by earlier tests."""
    import logging

    from app.core.logging_config import RedactUrlSecrets

    httpx_logger = logging.getLogger("httpx")
    monkeypatch.setattr(httpx_logger, "level", logging.NOTSET)
    monkeypatch.setattr(httpx_logger, "filters", [f for f in httpx_logger.filters if not isinstance(f, RedactUrlSecrets)])
    caplog.set_level(logging.INFO)

    assert maintenance.main(["check-storage"]) == 0
    request_lines = [r.getMessage() for r in caplog.records if r.name == "httpx"]
    assert request_lines == []  # no per-request lines at all, so no signed URLs
    assert httpx_logger.getEffectiveLevel() >= logging.WARNING


# ---- one unsignable photo must not take the report pages down ------------------------------------------------

def test_a_missing_report_photo_does_not_break_the_queue_or_the_review(client, h, supabase, emails):
    broken = submit_report(client, h["alice"], photo=("a.png", png_bytes(), "image/png")).json()
    healthy = submit_report(client, h["bob"], photo=("b.png", png_bytes(), "image/png")).json()
    supabase.objects.pop(broken["photos"][0]["s3_object_key"])
    storage.signed_urls.clear()

    queue = client.get(f"{API}/reports", headers=h["admin"])
    assert queue.status_code == 200
    urls = {r["id"]: r["photos"][0]["presigned_url"] for r in queue.json()["items"]}
    assert urls[broken["id"]] is None and urls[healthy["id"]]
    assert client.get(f"{API}/users/me/reports", headers=h["alice"]).status_code == 200

    emails.clear()
    review = client.patch(f"{API}/reports/{broken['id']}/review", json={"decision": "rejected"}, headers=h["admin"])
    assert review.status_code == 200 and review.json()["report_status"] == "rejected"
    assert len(emails) == 1  # the student is told; before, the 503 after the commit dropped this e-mail


def test_report_queue_loads_when_photo_signing_is_down(client, h, supabase):
    submit_report(client, h["alice"], photo=("a.png", png_bytes(), "image/png"))
    storage.signed_urls.clear()
    supabase.fail_next.append(("POST", 500))
    r = client.get(f"{API}/reports", headers=h["admin"])
    assert r.status_code == 200 and r.json()["items"][0]["photos"][0]["presigned_url"] is None
