"""Shared fixtures for the domain tests.

- Database: in-memory SQLite built from the models (fast). Tests that need PostgreSQL
  behaviour (row locks, migrations) live in test_postgres.py and use TEST_DATABASE_URL.
- Auth: get_clerk_user_id is overridden so "Authorization: Bearer test:<clerk_id>" acts as a
  verified Clerk token. Clerk verification itself is covered by test_auth.py.
- Storage: an in-memory Supabase Storage (tests/fake_supabase.py) behind the real HTTP client.
  Resend: notifications.deliver is captured, never sent.
"""

import struct
import zlib

import pytest
from fastapi import Request
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.clerk_auth import get_clerk_user_id, get_optional_clerk_user_id
from app.core.config import settings
from app.core.database import Base, get_db
from app.main import app
from app.models.user import User
from app.services import email as notifications
from app.services import storage
from tests.fake_supabase import FakeSupabase

BUCKET = "test-bucket"


def png_bytes(width: int = 2, height: int = 2) -> bytes:
    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    raw = b"".join(b"\x00" + b"\xff\x00\x00" * width for _ in range(height))
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw))
        + chunk(b"IEND", b"")
    )


def jpeg_bytes() -> bytes:
    """A real, decodable JPEG (uploads are decoded and re-encoded)."""
    import io

    from PIL import Image

    out = io.BytesIO()
    Image.new("RGB", (4, 4), (255, 0, 0)).save(out, format="JPEG")
    return out.getvalue()


ELF_BYTES = b"\x7fELF\x02\x01\x01\x00" + b"\x00" * 120


@pytest.fixture(autouse=True)
def _no_real_providers(monkeypatch):
    """The suite must never reach the developer's Clerk or Resend account, although `settings` is loaded from
    backend/.env. Tests that need a provider replace the call and set a fake key themselves. The unroutable address
    stops anything that is forgotten."""
    monkeypatch.setattr(settings, "CLERK_SECRET_KEY", "")
    monkeypatch.setattr(settings, "CLERK_API_URL", "https://clerk.invalid/v1")
    monkeypatch.setattr(settings, "RESEND_API_KEY", "")


@pytest.fixture(autouse=True)
def _reset_rate_limits(monkeypatch):
    from app.core.rate_limit import limiter

    monkeypatch.setattr(settings, "RATE_LIMIT_BACKEND", "memory")  # whatever the developer's backend/.env says
    limiter.reset()
    yield
    limiter.reset()


@pytest.fixture(autouse=True)
def _storage_mode(monkeypatch, tmp_path):
    """Tests decide their storage mode themselves, whatever the developer's backend/.env says (it may set
    STORAGE_BACKEND=local). Default: Supabase, through the in-memory fake when a test asks for `supabase`.
    Local mode, when a test switches to it, writes under a temporary directory, never into the repository."""
    monkeypatch.setattr(settings, "STORAGE_BACKEND", "supabase")
    monkeypatch.setattr(settings, "LOCAL_STORAGE_DIR", str(tmp_path / "local-storage"))


@pytest.fixture
def supabase(monkeypatch):
    """The private storage bucket, in memory. `supabase.objects` maps key -> StoredObject."""
    fake = FakeSupabase(BUCKET)
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://testproject.supabase.co")
    monkeypatch.setattr(settings, "SUPABASE_SERVICE_ROLE_KEY", fake.service_key)
    monkeypatch.setattr(settings, "SUPABASE_STORAGE_BUCKET", BUCKET)
    monkeypatch.setattr(storage, "_transport", fake.transport)
    storage.reset_client()
    yield fake
    storage.reset_client()


@pytest.fixture
def emails(monkeypatch):
    sent = []
    monkeypatch.setattr(notifications, "deliver", lambda email: sent.append(email))
    return sent


@pytest.fixture(autouse=True)
def clerk_deletions(monkeypatch):
    """Never call the real Clerk API from tests. Records the Clerk IDs asked to be deleted."""
    from app.services import clerk_users

    deleted = []
    monkeypatch.setattr(clerk_users, "delete_clerk_user", lambda clerk_user_id: deleted.append(clerk_user_id) or True)
    return deleted


@pytest.fixture
def Session():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    yield sessionmaker(bind=engine, expire_on_commit=False)
    engine.dispose()


def _fake_clerk_user_id(request: Request) -> str:
    from fastapi import HTTPException

    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer test:"):
        raise HTTPException(401, "Authentication is required.")
    return header.removeprefix("Bearer test:")


def _fake_optional_clerk_user_id(request: Request) -> str | None:
    if not request.headers.get("Authorization", "").strip():
        return None
    return _fake_clerk_user_id(request)


@pytest.fixture
def client(Session, supabase, emails, monkeypatch):
    from app.core import database


    monkeypatch.setattr(database, "engine", Session.kw["bind"])

    def override_get_db():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_clerk_user_id] = _fake_clerk_user_id
    app.dependency_overrides[get_optional_clerk_user_id] = _fake_optional_clerk_user_id
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def users(Session):
    """Three provisioned accounts. Returns {name: (User, headers)}."""
    rows = {
        "alice": User(clerk_user_id="user_alice", email="alice@campus.edu", role="student", first_name="Alice", student_id="20240001"),
        "bob": User(clerk_user_id="user_bob", email="bob@campus.edu", role="student", first_name="Bob", student_id="20240002"),
        "admin": User(clerk_user_id="user_admin", email="desk@campus.edu", role="administrator", first_name="Desk"),
    }
    with Session() as db:
        db.add_all(rows.values())
        db.commit()
    return {name: (u, {"Authorization": f"Bearer test:{u.clerk_user_id}"}) for name, u in rows.items()}


@pytest.fixture
def h(users):
    """Auth headers by name: h['alice'], h['bob'], h['admin']."""
    return {name: headers for name, (_u, headers) in users.items()}


def submit_report(client, headers, *, report_type="found", photo=None, **fields):
    data = {
        "report_type": report_type,
        "title": "Blue Water Bottle",
        "description": "Blue steel bottle near the library entrance.",
        "location": "University Library",
        "reported_date": "2026-01-10",
        "category": "bottles",
        **fields,
    }
    files = {"photo": photo} if photo else None
    return client.post("/api/v1/reports", data=data, files=files, headers=headers)


def create_item(client, admin_headers, **fields):
    body = {"title": "Black Smartphone", "category": "phone", "description": "Black phone, cracked case.",
            "location_found_or_lost": "Engineering Building", "found_date": "2026-01-05", **fields}
    response = client.post("/api/v1/items", json=body, headers=admin_headers)
    assert response.status_code == 201, response.text
    return response.json()


def submit_claim(client, headers, item_id, message="It has my initials scratched under the case."):
    return client.post("/api/v1/claims", json={"item_id": item_id, "claim_message": message}, headers=headers)
