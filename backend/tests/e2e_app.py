"""Real FastAPI app for browser end-to-end tests (frontend/e2e). TEST USE ONLY.

What is real: every route, service, Pydantic schema, RBAC/ownership check, rate-limit and
middleware, Alembic migrations, and PostgreSQL (E2E_DATABASE_URL).

What is replaced, and only here:
- Clerk: `Authorization: Bearer test:<clerk_user_id>` is accepted as a verified token for the
  three fixture accounts below. Unknown IDs get 401. The JWT verifier itself is covered by
  tests/test_auth.py.
- Supabase Storage: an in-memory fake behind the real HTTP client. Resend: emails are recorded, never sent.
- POST /__e2e__/reset: drops all rows, re-creates the fixture accounts and empties the fake bucket.

This module is not part of the runtime image (backend/Dockerfile copies only app/ and alembic/)
and refuses to start when ENVIRONMENT is staging or production.

    E2E_DATABASE_URL=postgresql://... uvicorn tests.e2e_app:app --port 8765
"""

import os

from alembic import command
from alembic.config import Config
from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import text

from app.core.config import settings

if settings.ENVIRONMENT.lower() in {"staging", "production", "prod"} or os.environ.get("ENVIRONMENT", "").lower() in {"staging", "production", "prod"}:
    raise RuntimeError("tests.e2e_app is a test harness and must never run in staging or production.")

DATABASE_URL = os.environ.get("E2E_DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError("Set E2E_DATABASE_URL to a disposable PostgreSQL database (all rows are deleted).")

BUCKET = "e2e-bucket"
FIXTURE_USERS = {
    "user_e2e_admin": {"email": "desk.e2e@example.test", "role": "administrator", "first_name": "Desk", "last_name": "Staff", "student_id": None},
    "user_e2e_alice": {"email": "alice.e2e@example.test", "role": "student", "first_name": "Alice", "last_name": "Tan", "student_id": "2024000111"},
    "user_e2e_bob": {"email": "bob.e2e@example.test", "role": "student", "first_name": "Bob", "last_name": "Cruz", "student_id": "2024000222"},
}


settings.DATABASE_URL = DATABASE_URL
settings.RATE_LIMIT_ENABLED = os.environ.get("E2E_RATE_LIMIT", "false") == "true"
settings.RESEND_API_KEY = ""
settings.CLERK_SECRET_KEY = ""  # never the real Clerk account from backend/.env

from app.core import database  # noqa: E402
from app.core.clerk_auth import get_clerk_user_id, get_optional_clerk_user_id  # noqa: E402
from app.main import app  # noqa: E402
from app.models.user import User  # noqa: E402
from app.services import clerk_users  # noqa: E402
from app.services import email as notifications  # noqa: E402
from app.services import storage  # noqa: E402
from tests.fake_supabase import FakeSupabase  # noqa: E402

FAKE_STORAGE = FakeSupabase(BUCKET)
settings.SUPABASE_URL = "https://e2e.supabase.co"
settings.SUPABASE_SERVICE_ROLE_KEY = FAKE_STORAGE.service_key
settings.SUPABASE_STORAGE_BUCKET = BUCKET
storage._transport = FAKE_STORAGE.transport

database.engine = database.make_engine(DATABASE_URL)
database.SessionLocal.configure(bind=database.engine)

SENT_EMAILS: list[dict] = []


def _record_email(message) -> bool:
    SENT_EMAILS.append({"to": message.to, "subject": message.subject})
    return True


notifications.deliver = _record_email
clerk_users.set_username = lambda *_: None  # accepts every student ID change


def _test_clerk_user_id(request: Request) -> str:
    header = request.headers.get("Authorization", "")
    clerk_id = header.removeprefix("Bearer test:") if header.startswith("Bearer test:") else ""
    if clerk_id not in FIXTURE_USERS:
        raise HTTPException(401, "Authentication is required.", headers={"WWW-Authenticate": "Bearer"})
    return clerk_id


def _test_optional_clerk_user_id(request: Request) -> str | None:
    """Public catalog routes: no header is an anonymous visitor, a supplied one is checked like everywhere else."""
    return _test_clerk_user_id(request) if request.headers.get("Authorization", "").strip() else None


app.dependency_overrides[get_clerk_user_id] = _test_clerk_user_id
app.dependency_overrides[get_optional_clerk_user_id] = _test_optional_clerk_user_id


def _migrate() -> None:
    backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    cfg = Config(os.path.join(backend_dir, "alembic.ini"))
    cfg.attributes["database_url"] = DATABASE_URL
    command.upgrade(cfg, "head")


def reset() -> None:
    with database.engine.begin() as conn:
        conn.execute(text("TRUNCATE claim_status_history, claim_messages, claims, item_photos, item_reports, items, users CASCADE"))
    with database.SessionLocal() as db:
        db.add_all(User(clerk_user_id=cid, **fields) for cid, fields in FIXTURE_USERS.items())
        db.commit()
    storage.reset_client()
    FAKE_STORAGE.objects.clear()
    FAKE_STORAGE.tokens.clear()
    SENT_EMAILS.clear()


router = APIRouter(prefix="/__e2e__", include_in_schema=False)


@router.post("/reset")
def reset_endpoint():
    reset()
    return {"status": "reset"}


@router.get("/emails")
def emails_endpoint():
    return SENT_EMAILS


app.include_router(router)
_migrate()
reset()
