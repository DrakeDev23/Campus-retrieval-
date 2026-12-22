"""Local photo storage (STORAGE_BACKEND=local, development only)."""

import time
from urllib.parse import parse_qs, urlparse

import pytest

from app.core.config import Settings, settings
from app.services import storage
from tests.conftest import create_item, png_bytes, submit_report


@pytest.fixture
def local(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "STORAGE_BACKEND", "local")
    monkeypatch.setattr(settings, "LOCAL_STORAGE_DIR", str(tmp_path))
    monkeypatch.setattr(settings, "SUPABASE_URL", "")
    return tmp_path


def _upload_item_photo(client, h, item_id):
    r = client.post(f"/api/v1/items/{item_id}/photos", files={"file": ("p.png", png_bytes(), "image/png")}, headers=h["admin"])
    assert r.status_code == 201, r.text
    return r.json()


def test_report_photo_is_saved_on_disk_and_served_through_a_signed_link(client, h, local):
    r = submit_report(client, h["alice"], photo=("a.png", png_bytes(), "image/png"))
    assert r.status_code == 201, r.text
    photo = r.json()["photos"][0]
    assert (local / photo["s3_object_key"]).is_file()

    url = photo["presigned_url"]
    assert url.startswith("/api/v1/local-storage/") and "sig=" in url and "exp=" in url
    served = client.get(url)  # no Authorization header: like an <img> tag
    assert served.status_code == 200 and served.headers["content-type"] == "image/png"
    assert served.content == (local / photo["s3_object_key"]).read_bytes()


def test_links_without_a_valid_signature_or_after_expiry_are_refused(client, h, local, monkeypatch):
    item = create_item(client, h["admin"])
    photo = _upload_item_photo(client, h, item["id"])
    parsed = urlparse(photo["presigned_url"])
    q = {k: v[0] for k, v in parse_qs(parsed.query).items()}
    base = parsed.path
    flip = lambda s: s[:-1] + ("A" if s[-1] != "A" else "B")
    for bad in (
        base,  # no signature at all
        f"{base}?exp={q['exp']}&sig={flip(q['sig'])}",  # altered signature
        f"{base}?exp={int(q['exp']) + 3600}&sig={q['sig']}",  # extended expiry
        f"/api/v1/local-storage/items/{item['id']}/other.png?exp={q['exp']}&sig={q['sig']}",  # signature for another file
    ):
        assert client.get(bad).status_code in (404, 422), bad
    monkeypatch.setattr(time, "time", lambda: int(q["exp"]) + 1)
    assert client.get(photo["presigned_url"]).status_code == 404  # expired


def test_path_traversal_is_refused(client, local):
    for key in ("../etc/passwd.png", "a/../../x.png", "..%2F..%2Fx.png", "reports/x.exe", "reports/x"):
        sig_url = f"/api/v1/local-storage/{key}?exp=9999999999&sig=x"
        assert client.get(sig_url).status_code == 404, key
    assert storage.local_path("../x.png") is None and storage.local_path("a/b.png") is not None


def test_the_route_is_off_unless_local_mode_is_on(client, h, local, monkeypatch):
    item = create_item(client, h["admin"])
    photo = _upload_item_photo(client, h, item["id"])
    monkeypatch.setattr(settings, "STORAGE_BACKEND", "supabase")
    assert client.get(photo["presigned_url"]).status_code == 404


def test_deleting_removes_the_file(client, h, local):
    item = create_item(client, h["admin"])
    photo = _upload_item_photo(client, h, item["id"])
    path = local / photo["s3_object_key"]
    assert path.is_file()
    assert client.delete(f"/api/v1/items/{item['id']}/photos/{photo['id']}", headers=h["admin"]).status_code == 204
    assert not path.exists()


def test_a_file_is_never_overwritten(local):
    image = storage.ValidatedImage(png_bytes(), "image/png", "png", None)
    storage.put_object("items/x/one.png", image)
    with pytest.raises(storage.StorageUnavailable):
        storage.put_object("items/x/one.png", image)


def test_without_any_storage_the_error_says_what_to_do(client, h, monkeypatch):
    monkeypatch.setattr(settings, "STORAGE_BACKEND", "supabase")
    monkeypatch.setattr(settings, "SUPABASE_URL", "")
    r = submit_report(client, h["alice"], photo=("a.png", png_bytes(), "image/png"))
    assert r.status_code == 503
    assert "not set up" in r.json()["error"]["message"] and "without a photo" in r.json()["error"]["message"]
    assert submit_report(client, h["alice"]).status_code == 201  # the same report without a photo still works


def test_local_storage_is_refused_outside_development():
    deployed = Settings(ENVIRONMENT="production", STORAGE_BACKEND="local")
    assert any("STORAGE_BACKEND" in p for p in deployed.production_problems())


@pytest.mark.parametrize("value", ["supabasesbro a", "supabse", "s3", ""])
def test_a_misspelled_storage_backend_stops_startup_with_a_clear_message(value):
    from pydantic import ValidationError

    with pytest.raises(ValidationError) as caught:
        Settings(_env_file=None, STORAGE_BACKEND=value)
    assert "STORAGE_BACKEND must be supabase or local" in str(caught.value)


@pytest.mark.parametrize("value, expected", [("supabase", "supabase"), (" Supabase ", "supabase"), ("LOCAL", "local")])
def test_storage_backend_accepts_both_modes_case_insensitively(value, expected):
    assert Settings(_env_file=None, STORAGE_BACKEND=value).STORAGE_BACKEND == expected
