"""Upload validation and S3 handling (implementation-plan.md Phase 5, security-design.md §9)."""

from urllib.parse import parse_qs, urlparse

import pytest
from sqlalchemy import select

from app.core.config import settings
from app.models.item_report import ItemReport
from app.services import storage
from tests.conftest import ELF_BYTES, create_item, jpeg_bytes, png_bytes, submit_report


def test_report_with_png_is_stored_privately_in_s3(client, h, s3, Session):
    response = submit_report(client, h["alice"], photo=("../../etc/passwd.png", png_bytes(), "image/png"))
    assert response.status_code == 201, response.text
    photo = response.json()["photos"][0]
    report_id = response.json()["id"]
    assert photo["report_id"] == report_id and photo["item_id"] is None
    assert photo["mime_type"] == "image/png" and photo["is_primary"] is True
    assert photo["s3_object_key"].startswith(f"reports/{report_id}/") and photo["s3_object_key"].endswith(".png")
    assert photo["original_filename"] == "passwd.png"
    head = s3.head_object(Bucket=settings.AWS_S3_BUCKET, Key=photo["s3_object_key"])
    assert head["ServerSideEncryption"] == "AES256"


def test_presigned_url_expires_after_15_minutes(client, h):
    photo = submit_report(client, h["alice"], photo=("a.jpg", jpeg_bytes(), "image/jpeg")).json()["photos"][0]
    query = parse_qs(urlparse(photo["presigned_url"]).query)
    assert query["X-Amz-Expires"] == ["900"]


def test_executable_renamed_to_jpg_is_rejected_by_magic_bytes(client, h, s3, Session):
    response = submit_report(client, h["alice"], photo=("cat.jpg", ELF_BYTES, "image/jpeg"))
    assert response.status_code == 415
    assert response.json()["error"]["code"] == "UNSUPPORTED_MEDIA_TYPE"
    with Session() as db:
        assert db.scalar(select(ItemReport)) is None
    assert s3.list_objects_v2(Bucket=settings.AWS_S3_BUCKET).get("KeyCount") == 0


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


def test_s3_object_is_deleted_when_database_commit_fails(client, h, s3, monkeypatch):
    from sqlalchemy.orm import Session as OrmSession

    def failing_commit(self):
        raise RuntimeError("simulated database failure")

    monkeypatch.setattr(OrmSession, "commit", failing_commit)
    with pytest.raises(RuntimeError):
        submit_report(client, h["alice"], photo=("a.png", png_bytes(), "image/png"))
    assert s3.list_objects_v2(Bucket=settings.AWS_S3_BUCKET).get("KeyCount") == 0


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


def test_deleting_photo_removes_s3_object(client, h, s3):
    item = create_item(client, h["admin"])
    photo = client.post(f"/api/v1/items/{item['id']}/photos", files={"file": ("p.png", png_bytes(), "image/png")}, headers=h["admin"]).json()
    client.delete(f"/api/v1/items/{item['id']}/photos/{photo['id']}", headers=h["admin"])
    assert s3.list_objects_v2(Bucket=settings.AWS_S3_BUCKET).get("KeyCount") == 0


def test_students_cannot_see_photos_of_non_active_items(client, h):
    item = create_item(client, h["admin"])
    photo = client.post(f"/api/v1/items/{item['id']}/photos", files={"file": ("p.png", png_bytes(), "image/png")}, headers=h["admin"]).json()
    client.patch(f"/api/v1/items/{item['id']}/status", json={"item_status": "archived"}, headers=h["admin"])
    assert client.get(f"/api/v1/items/{item['id']}/photos", headers=h["alice"]).status_code == 404
    assert client.get(f"/api/v1/items/{item['id']}/photos/{photo['id']}", headers=h["alice"]).status_code == 404
    assert client.get(f"/api/v1/items/{item['id']}/photos/{photo['id']}", headers=h["admin"]).status_code == 200
