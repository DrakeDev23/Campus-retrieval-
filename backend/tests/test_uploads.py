"""Upload hardening: chunked bodies, image decoding and metadata stripping (security-design.md §9)."""

import io

from PIL import Image

from app.core.config import settings
from tests.conftest import jpeg_bytes, png_bytes, submit_report

API = "/api/v1"


def _chunks(total: int, size: int = 64 * 1024):
    yield b'--zzz\r\nContent-Disposition: form-data; name="description"\r\n\r\n'  # valid start, endless field
    sent = 0
    while sent < total:
        piece = min(size, total - sent)
        sent += piece
        yield b"x" * piece


def test_chunked_body_without_content_length_is_stopped_at_the_limit(client, h, monkeypatch):
    monkeypatch.setattr(settings, "MAX_UPLOAD_BYTES", 1024)
    seen = []

    def counting():
        for piece in _chunks(5 * 1024 * 1024):
            seen.append(len(piece))
            yield piece

    response = client.post(
        f"{API}/reports", content=counting(),
        headers={**h["alice"], "Content-Type": "multipart/form-data; boundary=zzz"},
    )
    assert "content-length" not in {k.lower() for k in response.request.headers}
    assert response.status_code == 413 and response.json()["error"]["code"] == "CONTENT_TOO_LARGE"


def test_valid_upload_still_works_through_the_body_limit(client, h):
    assert submit_report(client, h["alice"], photo=("a.png", png_bytes(), "image/png")).status_code == 201


def test_truncated_image_with_valid_header_is_rejected(client, h):
    broken = png_bytes()[:40]
    assert submit_report(client, h["alice"], photo=("a.png", broken, "image/png")).status_code == 415


def test_image_with_appended_payload_is_stored_without_the_payload(client, h, supabase):
    payload = b"<?php system($_GET['c']); ?>"
    response = submit_report(client, h["alice"], photo=("a.png", png_bytes() + payload, "image/png"))
    assert response.status_code == 201
    key = response.json()["photos"][0]["s3_object_key"]
    stored = supabase.objects[key].data
    assert payload not in stored
    assert Image.open(io.BytesIO(stored)).size == (2, 2)


def test_exif_gps_metadata_is_removed(client, h, supabase):
    image = Image.new("RGB", (8, 8), (10, 20, 30))
    exif = Image.Exif()
    exif[0x010F] = "SecretPhoneMaker"
    exif[0x8825] = {1: "N", 2: (14.0, 35.0, 0.0), 3: "E", 4: (121.0, 3.0, 0.0)}  # GPS IFD
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", exif=exif)
    assert b"SecretPhoneMaker" in buffer.getvalue()

    response = submit_report(client, h["alice"], photo=("a.jpg", buffer.getvalue(), "image/jpeg"))
    assert response.status_code == 201
    key = response.json()["photos"][0]["s3_object_key"]
    stored = supabase.objects[key].data
    assert b"SecretPhoneMaker" not in stored
    assert not Image.open(io.BytesIO(stored)).getexif()


def test_jpeg_comment_is_removed(client, h, supabase):
    buffer = io.BytesIO()
    Image.new("RGB", (8, 8), (10, 20, 30)).save(buffer, format="JPEG", comment=b"Taken by SecretName at home")
    response = submit_report(client, h["alice"], photo=("a.jpg", buffer.getvalue(), "image/jpeg"))
    assert response.status_code == 201
    stored = supabase.objects[response.json()["photos"][0]["s3_object_key"]].data
    assert b"SecretName" in buffer.getvalue() and b"SecretName" not in stored


def test_oversized_dimensions_are_refused(client, h, monkeypatch):
    monkeypatch.setattr(settings, "MAX_IMAGE_PIXELS", 10)
    response = submit_report(client, h["alice"], photo=("a.png", png_bytes(4, 4), "image/png"))
    assert response.status_code == 413


def test_jpeg_and_webp_round_trip(client, h):
    assert submit_report(client, h["alice"], photo=("a.jpg", jpeg_bytes(), "image/jpeg")).status_code == 201
    buffer = io.BytesIO()
    Image.new("RGB", (4, 4)).save(buffer, format="WEBP")
    assert submit_report(client, h["alice"], title="Second bottle", photo=("a.webp", buffer.getvalue(), "image/webp")).status_code == 201
