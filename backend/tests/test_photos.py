"""Upload validation and Supabase Storage handling (implementation-plan.md Phase 5, security-design.md §9)."""

from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from sqlalchemy import select

from app.core.config import settings
from app.models.item_report import ItemReport
from app.services import storage
from tests.conftest import ELF_BYTES, create_item, jpeg_bytes, png_bytes, submit_report


def test_report_with_png_is_stored_privately_in_the_bucket(client, h, supabase, Session):
    response = submit_report(client, h["alice"], photo=("../../etc/passwd.png", png_bytes(), "image/png"))
    assert response.status_code == 201, response.text
    photo = response.json()["photos"][0]
    report_id = response.json()["id"]
    assert photo["report_id"] == report_id and photo["item_id"] is None
    assert photo["mime_type"] == "image/png" and photo["is_primary"] is True
    assert photo["s3_object_key"].startswith(f"reports/{report_id}/") and photo["s3_object_key"].endswith(".png")
    assert photo["original_filename"] == "passwd.png"
    stored = supabase.objects[photo["s3_object_key"]]
    assert stored.content_type == "image/png"
    assert supabase.public is False  # the bucket is private: nothing is readable without a signature


def test_photo_urls_are_signed_supabase_urls_that_expire_after_15_minutes(client, h, supabase):
    photo = submit_report(client, h["alice"], photo=("a.jpg", jpeg_bytes(), "image/jpeg")).json()["photos"][0]
    url = urlparse(photo["presigned_url"])
    assert url.netloc == "testproject.supabase.co"
    assert url.path == f"/storage/v1/object/sign/{supabase.bucket}/{photo['s3_object_key']}" and parse_qs(url.query)["token"]
    assert supabase.sign_requests[-1]["expiresIn"] == 900
    with httpx.Client(transport=supabase.transport) as anonymous:  # what a browser would do: no credentials
        assert anonymous.get(photo["presigned_url"]).content == supabase.objects[photo["s3_object_key"]].data
        supabase.advance(901)
        assert anonymous.get(photo["presigned_url"]).status_code == 400


def test_stored_photo_is_not_readable_without_a_signature(client, h, supabase):
    key = submit_report(client, h["alice"], photo=("a.png", png_bytes(), "image/png")).json()["photos"][0]["s3_object_key"]
    with httpx.Client(transport=supabase.transport) as anonymous:
        base = "https://testproject.supabase.co/storage/v1/object"
        assert anonymous.get(f"{base}/{supabase.bucket}/{key}").status_code == 401
        assert anonymous.get(f"{base}/public/{supabase.bucket}/{key}").status_code == 404
        assert anonymous.get(f"{base}/sign/{supabase.bucket}/{key}?token=guess").status_code == 400


def test_the_service_role_key_never_reaches_a_client_response(client, h, supabase):
    item = create_item(client, h["admin"])
    client.post(f"/api/v1/items/{item['id']}/photos", files={"file": ("p.png", png_bytes(), "image/png")}, headers=h["admin"])
    responses = [client.get(f"/api/v1/items/{item['id']}", headers=h["alice"]), client.get(f"/api/v1/items/{item['id']}/photos", headers=h["admin"]),
                 client.get("/api/v1/items", headers=h["alice"])]
    for response in responses:
        assert supabase.service_key not in response.text and "apikey" not in response.text.lower()


def test_executable_renamed_to_jpg_is_rejected_by_magic_bytes(client, h, supabase, Session):
    response = submit_report(client, h["alice"], photo=("cat.jpg", ELF_BYTES, "image/jpeg"))
    assert response.status_code == 415
    assert response.json()["error"]["code"] == "UNSUPPORTED_MEDIA_TYPE"
    with Session() as db:
        assert db.scalar(select(ItemReport)) is None
    assert supabase.objects == {}


@pytest.mark.parametrize("payload", [b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>", b"GIF89a" + b"\x00" * 32, b"%PDF-1.4\n"])
def test_non_allowlisted_types_are_rejected(client, h, payload):
    assert submit_report(client, h["alice"], photo=("x.png", payload, "image/png")).status_code == 415


def test_declared_type_must_match_content(client, h):
    response = submit_report(client, h["alice"], photo=("x.jpg", png_bytes(), "image/jpeg"))
    assert response.status_code == 415


def test_oversized_upload_is_rejected_with_413(client, h, monkeypatch):
    monkeypatch.setattr(settings, "MAX_UPLOAD_BYTES", 1024)
    big = png_bytes() + b"\x00" * 2048
    response = submit_report(client, h["alice"], photo=("big.png", big, "image/png"))
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "CONTENT_TOO_LARGE"


def test_uploaded_object_is_deleted_when_database_commit_fails(client, h, supabase, monkeypatch):
    from sqlalchemy.orm import Session as OrmSession

    def failing_commit(self):
        raise RuntimeError("simulated database failure")

    monkeypatch.setattr(OrmSession, "commit", failing_commit)
    with pytest.raises(RuntimeError):
        submit_report(client, h["alice"], photo=("a.png", png_bytes(), "image/png"))
    assert supabase.objects == {}


def test_storage_outage_returns_503_and_writes_nothing(client, h, Session, monkeypatch):
    def broken(*_a, **_k):
        raise storage.StorageUnavailable

    monkeypatch.setattr(storage, "put_object", broken)
    response = submit_report(client, h["alice"], photo=("a.png", png_bytes(), "image/png"))
    assert response.status_code == 503
    with Session() as db:
        assert db.scalar(select(ItemReport)) is None


def test_item_photo_management_is_admin_only(client, h):
    item = create_item(client, h["admin"])
    upload = lambda headers: client.post(f"/api/v1/items/{item['id']}/photos", files={"file": ("p.png", png_bytes(), "image/png")}, headers=headers)
    assert upload(h["alice"]).status_code == 403

    first = upload(h["admin"]).json()
    second = upload(h["admin"]).json()
    assert first["is_primary"] is True and second["is_primary"] is False

    r = client.patch(f"/api/v1/items/{item['id']}/photos/{second['id']}/primary", headers=h["admin"])
    assert r.status_code == 200 and r.json()["is_primary"] is True
    photos = client.get(f"/api/v1/items/{item['id']}/photos", headers=h["alice"]).json()
    assert [p["is_primary"] for p in photos] == [True, False] and photos[0]["id"] == second["id"]

    assert client.delete(f"/api/v1/items/{item['id']}/photos/{second['id']}", headers=h["alice"]).status_code == 403
    assert client.delete(f"/api/v1/items/{item['id']}/photos/{second['id']}", headers=h["admin"]).status_code == 204
    remaining = client.get(f"/api/v1/items/{item['id']}/photos", headers=h["admin"]).json()
    assert [(p["id"], p["is_primary"]) for p in remaining] == [(first["id"], True)]


def test_deleting_photo_removes_the_stored_object(client, h, supabase):
    item = create_item(client, h["admin"])
    photo = client.post(f"/api/v1/items/{item['id']}/photos", files={"file": ("p.png", png_bytes(), "image/png")}, headers=h["admin"]).json()
    client.delete(f"/api/v1/items/{item['id']}/photos/{photo['id']}", headers=h["admin"])
    assert supabase.objects == {}


def test_students_cannot_see_photos_of_non_active_items(client, h):
    item = create_item(client, h["admin"])
    photo = client.post(f"/api/v1/items/{item['id']}/photos", files={"file": ("p.png", png_bytes(), "image/png")}, headers=h["admin"]).json()
    client.patch(f"/api/v1/items/{item['id']}/status", json={"item_status": "archived"}, headers=h["admin"])
    assert client.get(f"/api/v1/items/{item['id']}/photos", headers=h["alice"]).status_code == 404
    assert client.get(f"/api/v1/items/{item['id']}/photos/{photo['id']}", headers=h["alice"]).status_code == 404
    assert client.get(f"/api/v1/items/{item['id']}/photos/{photo['id']}", headers=h["admin"]).status_code == 200
